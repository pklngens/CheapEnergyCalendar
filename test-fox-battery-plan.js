'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'FoxBatteryManager.gs'), 'utf8');
const weekday = new Date('2026-11-25T00:00:00.000Z');
const weekend = new Date('2026-11-28T00:00:00.000Z');

function createScriptContext(globals = {}) {
  const context = vm.createContext({
    Utilities: {
      formatDate(date, timeZone, format) {
        assert.equal(timeZone, 'UTC');
        switch (format) {
          case 'u':
            return String(date.getUTCDay() || 7);
          case 'H':
            return String(date.getUTCHours());
          case 'm':
            return String(date.getUTCMinutes());
          case 'HH:mm':
            return `${String(date.getUTCHours()).padStart(2, '0')}:` +
              String(date.getUTCMinutes()).padStart(2, '0');
          default:
            throw new Error(`Unexpected date format: ${format}`);
        }
      }
    },
    ...globals
  });
  vm.runInContext(source, context, { filename: 'FoxBatteryManager.gs' });
  return context;
}

function createPrices(date, { overnight = 0.25, midday = 0.10, evening = 0.20 } = {}) {
  return Array.from({ length: 96 }, (_, clockIndex) => {
    const hour = Math.floor(clockIndex / 4);
    const start = new Date(date.getTime() + clockIndex * 15 * 60 * 1000);
    const price = hour < 7
      ? overnight
      : hour >= 10 && hour < 15
        ? midday
        : hour >= 17 && hour < 22
          ? typeof evening === 'function' ? evening(clockIndex) : evening
          : 0.22;
    return {
      start,
      end: new Date(start.getTime() + 15 * 60 * 1000),
      clockIndex,
      price
    };
  });
}

function createPlan(context, prices, soc, date = weekday, middayOnly = true, options = {}) {
  return context.createFoxBatteryPlan(prices, soc, 'UTC', date, {
    middayOnly,
    notBefore: middayOnly
      ? new Date(date.getTime() + (10 * 60 + 15) * 60 * 1000)
      : undefined,
    ...options
  });
}

function assertPrice(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected ${expected}, got ${actual}`);
}

function energyChartsResponse(start, end, intervalSeconds, price = 100, count = Infinity) {
  const unix_seconds = [];
  const prices = [];
  for (let timestamp = start.getTime() / 1000;
       timestamp < end.getTime() / 1000 && unix_seconds.length < count;
       timestamp += intervalSeconds) {
    unix_seconds.push(timestamp);
    prices.push(price);
  }
  return JSON.stringify({ unix_seconds, price: prices, unit: 'EUR / MWh' });
}

function createScheduleContext({
  soc = 40,
  priceOptions = { overnight: 0.10, midday: 0.60, evening: 0.15 },
  propertyValues = {},
  enableError = null,
  tomorrowPriceError = null,
  onFetchPrices = () => {}
} = {}) {
  const properties = {
    FOX_API_KEY: 'test-key',
    FOX_DEVICE_SN: 'test-device',
    FOX_FD_POWER_W: '1200',
    FOX_BATTERY_CAPACITY_WH: '2400',
    ...propertyValues
  };
  const propertyOperations = [];
  const writes = [];
  const logs = [];
  const prices = createPrices(weekday, priceOptions);
  const scriptProperties = {
    getProperty(name) {
      return Object.prototype.hasOwnProperty.call(properties, name)
        ? properties[name]
        : null;
    },
    deleteProperty(name) {
      propertyOperations.push({ type: 'delete', name });
      delete properties[name];
    },
    setProperty(name, value) {
      propertyOperations.push({ type: 'set', name, value });
      properties[name] = value;
    }
  };
  const context = createScriptContext({
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    PropertiesService: {
      getScriptProperties: () => scriptProperties
    },
    Logger: { log: message => logs.push(message) }
  });
  const actualEnergyZeroPriceFetcher = context.fetchFoxEnergyZeroPrices;
  context.getFoxBatteryTimeZone = () => 'UTC';
  context.getFoxTodayBounds = () => ({ date: '2026-11-25', start: weekday });
  context.getFoxTomorrowBounds = () => ({ date: '2026-11-26', start: weekday });
  context.fetchFoxEnergyZeroPrices = dayBounds => {
    onFetchPrices(dayBounds);
    if (dayBounds.date === '2026-11-26' && tomorrowPriceError) {
      throw tomorrowPriceError;
    }
    return prices;
  };
  context.getFoxBatterySoc = () => soc;
  context.foxApiPost = (endpoint, apiKey, payload) => {
    if (endpoint === '/op/v3/device/scheduler/get') {
      return {
        maxGroupCount: 96,
        properties: { workmode: { enumList: ['SelfUse', 'Backup', 'ForceCharge'] } }
      };
    }
    assert.equal(endpoint, '/op/v3/device/scheduler/enable');
    if (enableError) {
      throw enableError;
    }
    writes.push(payload);
    return {};
  };
  return {
    context,
    properties,
    propertyOperations,
    writes,
    logs,
    prices,
    actualEnergyZeroPriceFetcher
  };
}

test('stored charge prices are parsed as finite numbers, including negative values', () => {
  const context = createScriptContext();
  const invalidValues = [
    null, undefined, '', '  ', 'abc', 'Infinity', 'NaN',
    Infinity, -Infinity, NaN
  ];

  invalidValues.forEach(value => {
    assert.equal(context.parseFoxStoredChargePrice(value), null);
  });
  assert.equal(context.parseFoxStoredChargePrice(' 0.32 '), 0.32);
  assert.equal(context.parseFoxStoredChargePrice(-0.12), -0.12);
  [
    '', '  ', 'abc', 'Infinity', '-Infinity', 'NaN'
  ].forEach(value => {
    assert.equal(context.getFoxStoredChargePrice({
      getProperty: name => {
        assert.equal(name, 'LAST_CHARGE_AVG_PRICE_EUR');
        return value;
      }
    }), null);
  });
  assert.equal(context.getFoxStoredChargePrice({
    getProperty: () => '-0.12'
  }), -0.12);
});

test('invalid direct and stored price values do not change planner thresholds', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday);
  const defaultPlan = createPlan(context, prices, 85);

  [null, '', 'abc', 'Infinity', 'NaN', Infinity, -Infinity, NaN].forEach(storedChargePrice => {
    const plan = createPlan(context, prices, 85, weekday, true, { storedChargePrice });
    assertPrice(plan.effectiveReferencePrice, 0.25);
    assertPrice(plan.minDischargePrice, defaultPlan.minDischargePrice);
    assertPrice(plan.eveningDischargePrice, defaultPlan.eveningDischargePrice);
  });
});

test('a valid negative stored price remains safe with negative overnight prices', () => {
  const prices = createPrices(weekday, { overnight: -0.20, evening: -0.10 });
  const plan = createPlan(createScriptContext(), prices, 85, weekday, true, {
    storedChargePrice: -0.12
  });

  assertPrice(plan.effectiveReferencePrice, -0.12);
  assertPrice(plan.minDischargePrice, 0.035);
  assertPrice(plan.eveningDischargePrice, 0.035);
});

test('a stored price raises both references when no primary or midday charge is scheduled', () => {
  const prices = createPrices(weekday, {
    overnight: 0.18,
    midday: 0.60,
    evening: 0.40
  });
  const storedChargePrice = 0.32;
  const noStoredPlan = createPlan(
    createScriptContext(),
    prices,
    85,
    weekday,
    false
  );
  const tomorrowPlan = createPlan(
    createScriptContext(),
    prices,
    85,
    weekday,
    false,
    { storedChargePrice }
  );
  const middayPlan = createPlan(
    createScriptContext(),
    prices,
    50,
    weekday,
    true,
    { storedChargePrice }
  );

  [tomorrowPlan, middayPlan].forEach(plan => {
    assert.equal(plan.middayTopUpScheduled, false);
    assertPrice(plan.effectiveReferencePrice, storedChargePrice);
    assertPrice(
      plan.minDischargePrice,
      Math.max(storedChargePrice * 1.18, storedChargePrice + 0.005) + 0.03
    );
    assertPrice(
      plan.eveningDischargePrice,
      storedChargePrice / 0.85 + 0.035
    );
  });
  assert.equal(middayPlan.requiredQuarters > 0, true);
  assert.equal(noStoredPlan.intervals[17 * 4].workMode, 'SelfUse');
  assert.equal(tomorrowPlan.intervals[17 * 4].workMode, 'Backup');
  assert.equal(middayPlan.intervals[17 * 4].workMode, 'Backup');
});

test('lower stored prices do not lower the current overnight reference', () => {
  const plan = createPlan(
    createScriptContext(),
    createPrices(weekday, { overnight: 0.25 }),
    85,
    weekday,
    true,
    { storedChargePrice: 0.12 }
  );

  assertPrice(plan.effectiveReferencePrice, 0.25);
  assertPrice(plan.minDischargePrice, 0.325);
  assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
});

test('a midday top-up supplies the evening reference but not the morning reference', () => {
  const storedChargePrice = 0.35;
  const plan = createPlan(
    createScriptContext(),
    createPrices(weekday, { overnight: 0.18, midday: 0.15, evening: 0.22 }),
    100,
    weekday,
    false,
    { storedChargePrice }
  );

  assert.equal(plan.middayTopUpScheduled, true);
  assertPrice(plan.effectiveReferencePrice, storedChargePrice);
  assertPrice(
    plan.minDischargePrice,
    Math.max(storedChargePrice * 1.18, storedChargePrice + 0.005) + 0.03
  );
  assertPrice(plan.eveningDischargePrice, 0.15 / 0.85 + 0.035);
});

test('a primary overnight charge uses the current overnight reference, not stored cost', () => {
  const plan = createPlan(
    createScriptContext(),
    createPrices(weekday, { overnight: 0.18, midday: 0.60, evening: 0.15 }),
    50,
    weekday,
    false,
    { storedChargePrice: 0.32 }
  );

  assertPrice(plan.effectiveReferencePrice, 0.18);
  assertPrice(plan.minDischargePrice, 0.18 * 1.18 + 0.03);
});

test('a first stored price averages overnight, midday, and negative-price charges by quarter', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, {
    overnight: 0.10,
    midday: 0.20,
    evening: 0.27
  });
  prices[90].price = -0.01;
  const plan = createPlan(context, prices, 84.99, weekday, false);
  const forceChargeIntervals = plan.intervals.filter(
    interval => interval.workMode === 'ForceCharge'
  );
  const updatedPrice = context.calculateFoxUpdatedStoredChargePrice({
    currentSoc: 84.99,
    storedChargePrice: null,
    intervals: plan.intervals,
    prices,
    batteryCapacityWh: 2400,
    forcePowerWatts: 1200,
    chargeEfficiency: 0.90
  });

  assert.equal(plan.middayTopUpScheduled, true);
  assert.equal(forceChargeIntervals.length, 8);
  assertPrice(updatedPrice, (2 * 0.10 + 5 * 0.20 - 0.01) / 8);
});

test('stored price weighting uses charged SoC and caps added SoC at full charge', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, {
    overnight: 0.10,
    midday: 0.20,
    evening: 0.27
  });
  prices[90].price = -0.01;
  const plan = createPlan(context, prices, 84.99, weekday, false);
  const forceChargeIntervals = plan.intervals.filter(
    interval => interval.workMode === 'ForceCharge'
  );
  const newChargeAverage = (2 * 0.10 + 5 * 0.20 - 0.01) / 8;
  const availableSoc = 100 - 84.99;
  const updatedPrice = context.calculateFoxUpdatedStoredChargePrice({
    currentSoc: 84.99,
    storedChargePrice: 0.30,
    intervals: plan.intervals,
    prices,
    batteryCapacityWh: 2400,
    forcePowerWatts: 1200,
    chargeEfficiency: 0.90
  });

  assert.equal(forceChargeIntervals.length, 8);
  assert.ok(
    forceChargeIntervals.length * 1200 * 0.90 * 0.25 / 2400 * 100 >
    availableSoc
  );
  assertPrice(
    updatedPrice,
    (0.30 * 84.99 + newChargeAverage * availableSoc) / 100
  );
});

test('stored price helper pairs charging intervals by clock index', () => {
  const context = createScriptContext();
  const intervals = [0, 1, 40, 41, 42].map(clockIndex => ({
    clockIndex,
    workMode: 'ForceCharge'
  }));
  const prices = [
    { clockIndex: 41, price: 0.30 },
    { clockIndex: 0, price: 0.10 },
    { clockIndex: 42, price: -0.10 },
    { clockIndex: 1, price: 0.20 },
    { clockIndex: 40, price: 0.30 }
  ];

  const updatedPrice = context.calculateFoxUpdatedStoredChargePrice({
    currentSoc: 20,
    storedChargePrice: null,
    intervals,
    prices,
    batteryCapacityWh: 2400,
    forcePowerWatts: 1200,
    chargeEfficiency: 0.90
  });

  assertPrice(updatedPrice, 0.16);
});

test('weighted charge price is persisted to five decimal places after scheduler success', () => {
  const { context, properties, propertyOperations } = createScheduleContext({
    soc: 40,
    priceOptions: { overnight: 0.123456, midday: 0.60, evening: 0.15 },
    propertyValues: { LAST_CHARGE_AVG_PRICE_EUR: '0.30000' }
  });

  context.updateFoxChargeSchedule(false);

  assert.equal(properties.LAST_CHARGE_AVG_PRICE_EUR, '0.19407');
  assert.deepEqual(propertyOperations, [{
    type: 'set',
    name: 'LAST_CHARGE_AVG_PRICE_EUR',
    value: '0.19407'
  }]);
});

test('a valid stored Script Property reaches planning and the schedule log', () => {
  const { context, logs } = createScheduleContext({
    soc: 85,
    priceOptions: { overnight: 0.18, midday: 0.60, evening: 0.15 },
    propertyValues: { LAST_CHARGE_AVG_PRICE_EUR: '0.32' }
  });
  const originalPlanner = context.createFoxBatteryPlan;
  let effectiveReferencePrice;
  context.createFoxBatteryPlan = (...args) => {
    const plan = originalPlanner(...args);
    effectiveReferencePrice = plan.effectiveReferencePrice;
    return plan;
  };

  context.updateFoxChargeSchedule(false);

  assertPrice(effectiveReferencePrice, 0.32);
  assert.match(logs[0], /effective overnight reference 0\.3200 EUR\/kWh/);
  assert.match(logs[0], /next-day replacement not applicable/);
});

test('stored charge price resets before planning at minSocOnGrid plus five', () => {
  const { context, properties, propertyOperations } = createScheduleContext({
    soc: 15,
    propertyValues: { LAST_CHARGE_AVG_PRICE_EUR: '0.40' }
  });
  const originalPlanner = context.createFoxBatteryPlan;
  let observedStoredPrice = 'not observed';
  context.createFoxBatteryPlan = (...args) => {
    observedStoredPrice = args[4].storedChargePrice;
    assert.equal(
      Object.prototype.hasOwnProperty.call(properties, 'LAST_CHARGE_AVG_PRICE_EUR'),
      false
    );
    return originalPlanner(...args);
  };

  context.updateFoxChargeSchedule(false);

  assert.equal(observedStoredPrice, null);
  assert.equal(propertyOperations[0].type, 'delete');
  assert.equal(propertyOperations[0].name, 'LAST_CHARGE_AVG_PRICE_EUR');
  assert.equal(propertyOperations[1].type, 'set');
  assert.equal(properties.LAST_CHARGE_AVG_PRICE_EUR, '0.10000');
});

test('stored price is not updated when scheduler enable fails', () => {
  const { context, propertyOperations } = createScheduleContext({
    soc: 40,
    propertyValues: { LAST_CHARGE_AVG_PRICE_EUR: '0.30' },
    enableError: new Error('scheduler rejected update')
  });

  assert.throws(
    () => context.updateFoxChargeSchedule(false),
    /scheduler rejected update/
  );
  assert.equal(propertyOperations.some(operation => operation.type === 'set'), false);
});

test('stored price is not overwritten when the accepted plan has no charging', () => {
  const { context, properties, propertyOperations } = createScheduleContext({
    soc: 85,
    propertyValues: { LAST_CHARGE_AVG_PRICE_EUR: '0.40' }
  });

  context.updateFoxChargeSchedule(false);

  assert.equal(properties.LAST_CHARGE_AVG_PRICE_EUR, '0.40');
  assert.equal(propertyOperations.some(operation => operation.type === 'set'), false);
});

for (const soc of [85, 100]) {
  test(`weekday midday SoC ${soc}% uses no-top-up thresholds without a top-up`, () => {
    const plan = createPlan(createScriptContext(), createPrices(weekday), soc);

    assertPrice(plan.effectiveReferencePrice, 0.25);
    assertPrice(plan.minDischargePrice, 0.325);
    assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
    assert.equal(plan.requiredQuarters, 0);
    assert.equal(plan.middayWindow, null);
    assert.equal(plan.middayTopUpScheduled, false);
    assert.ok(plan.intervals.every(interval => interval.workMode !== 'ForceCharge'));
    assert.equal(plan.intervals[17 * 4].workMode, 'Backup');
  });
}

test('a full battery without a top-up keeps the weekday morning evening-price floor', () => {
  const prices = createPrices(weekday, { overnight: 0.10, midday: 0.20, evening: 0.50 });
  const plan = createPlan(createScriptContext(), prices, 85);

  assertPrice(plan.minDischargePrice, 0.4);
  assert.equal(plan.intervals[10 * 4 + 2].workMode, 'Backup');
  assert.equal(plan.intervals[10 * 4 + 3].workMode, 'Backup');
});

test('a full battery without a top-up keeps the overnight evening threshold when prices are negative', () => {
  const prices = createPrices(weekday, {
    evening: clockIndex => clockIndex < 19 * 4 ? -0.12 : -0.07
  });
  const plan = createPlan(createScriptContext(), prices, 85);

  assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
  assert.equal(plan.intervals[19 * 4].workMode, 'Backup');
  assert.equal(plan.intervals[19 * 4 + 1].workMode, 'Backup');
});

test('anti-chatter still smooths an isolated positive-price quarter', () => {
  const prices = createPrices(weekday, {
    overnight: -0.10,
    evening: clockIndex => clockIndex === 19 * 4 + 2 ? 0.01 : 0.10
  });
  const plan = createPlan(createScriptContext(), prices, 85);

  assert.ok(plan.eveningDischargePrice > 0);
  assert.equal(plan.intervals[19 * 4 + 1].workMode, 'SelfUse');
  assert.equal(plan.intervals[19 * 4 + 2].workMode, 'SelfUse');
  assert.equal(plan.intervals[19 * 4 + 3].workMode, 'SelfUse');
});

test('negative all-in prices charge outside scheduled windows without a top-up', () => {
  const prices = createPrices(weekday, { evening: 0.05 });
  prices[62].price = -0.01;
  const plan = createPlan(createScriptContext(), prices, 50, weekday, false);

  assert.equal(plan.middayTopUpScheduled, false);
  assert.equal(plan.intervals[61].workMode, 'Backup');
  assert.equal(plan.intervals[62].workMode, 'ForceCharge');
  assert.equal(plan.intervals[63].workMode, 'Backup');
});

test('negative all-in prices do not charge at or above the SoC skip threshold', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, { evening: 0.05 });
  prices[62].price = -0.01;

  for (const soc of [85, 100]) {
    const plan = createPlan(context, prices, soc, weekday, false);
    assert.notEqual(plan.intervals[62].workMode, 'ForceCharge');
  }
});

test('a past negative-price interval is not force-charged in a midday re-evaluation', () => {
  const prices = createPrices(weekday);
  prices[40].price = -0.01;
  const plan = createPlan(createScriptContext(), prices, 100, weekday, true);

  assert.equal(plan.intervals[40].workMode, 'Backup');
});

test('midday re-evaluation collapses elapsed volatile intervals into one leading group', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday);
  for (let clockIndex = 0; clockIndex < 41; clockIndex++) {
    prices[clockIndex].price = clockIndex % 2 === 0 ? 0.10 : 0.50;
  }
  const notBefore = new Date(weekday.getTime() + (10 * 60 + 15) * 60 * 1000);
  const plan = createPlan(context, prices, 50, weekday, true, { notBefore });
  const groups = context.mergeFoxScheduleGroups(plan.intervals, {
    minSocOnGrid: 10,
    fdSoc: 100,
    fdPwr: 1200,
    maxSoc: 100
  }, 'UTC');
  const leadingGroups = groups.filter(group =>
    group.startHour < 10 || (group.startHour === 10 && group.startMinute < 15)
  );

  assert.ok(plan.intervals.slice(0, 41).every(
    interval => interval.workMode === plan.intervals[41].workMode
  ));
  assert.equal(leadingGroups.length, 1);
  assert.equal(leadingGroups[0].startHour, 0);
  assert.equal(leadingGroups[0].startMinute, 0);
  assert.ok(
    leadingGroups[0].endHour > 10 ||
    (leadingGroups[0].endHour === 10 && leadingGroups[0].endMinute >= 15)
  );
});

test('afternoon planning uses tomorrow overnight replacement cost without charging', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, {
    overnight: 0.25,
    midday: 0.60,
    evening: 0.20
  });
  const replacementPrices = createPrices(weekday, { overnight: 0.05 });
  const notBefore = new Date(weekday.getTime() + (14 * 60 + 15) * 60 * 1000);
  const plan = createPlan(context, prices, 50, weekday, false, {
    afternoonOnly: true,
    notBefore,
    replacementPrices
  });

  assert.equal(plan.middayTopUpScheduled, false);
  assert.equal(plan.middayWindow, null);
  assertPrice(plan.replacementAveragePrice, 0.05);
  assertPrice(plan.eveningDischargePrice, Math.max(
    0.05 / 0.85 + 0.03 + 0.005,
    0.20 * 0.85
  ));
  assert.ok(plan.intervals.every(interval => interval.workMode !== 'ForceCharge'));
  assert.ok(plan.intervals.slice(0, 57).every(
    interval => interval.workMode === plan.intervals[57].workMode
  ));
});

test('afternoon schedule log includes the next-day replacement price', () => {
  const { context, logs } = createScheduleContext();

  context.syncFoxESSForAfternoon();

  assert.match(logs[0], /next-day replacement 0\.1000 EUR\/kWh/);
});

test('negative wholesale price with non-negative all-in price does not force charge', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday);
  prices[62].price = -0.10;
  const allInPrices = context.applyFoxConsumerPrices(prices, {
    getProperty: name => name === 'ENERGY_TAX_EUR_KWH' ? '0.13' :
      name === 'VAT_PERCENTAGE' ? '21' : null
  });
  const plan = createPlan(context, allInPrices, 100, weekday, false);

  assert.ok(allInPrices[62].price >= 0);
  assert.notEqual(plan.intervals[62].workMode, 'ForceCharge');
});

test('a scheduled midday top-up lowers the morning threshold using inverter losses and battery wear', () => {
  const prices = createPrices(weekday, { overnight: 0.10, midday: 0.20, evening: 0.27 });
  const plan = createPlan(createScriptContext(), prices, 84.99);

  assert.equal(plan.middayTopUpScheduled, true);
  assertPrice(plan.minDischargePrice, 0.148);
});

test('no midday top-up keeps the strict morning multiplier and spread', () => {
  const prices = createPrices(weekday, { overnight: 0.10, midday: 0.60, evening: 0.15 });
  const plan = createPlan(createScriptContext(), prices, 50);

  assert.equal(plan.middayTopUpScheduled, false);
  assertPrice(plan.minDischargePrice, 0.148);
});

test('below the SoC limit an unprofitable midday top-up keeps the stricter thresholds', () => {
  const prices = createPrices(weekday, { midday: 0.30 });
  const plan = createPlan(createScriptContext(), prices, 84.99);

  assert.equal(plan.middayTopUpScheduled, false);
  assert.notEqual(plan.middayWindow, null);
  assertPrice(plan.minDischargePrice, 0.325);
  assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
  assert.ok(plan.intervals.every(interval => interval.workMode !== 'ForceCharge'));
});

test('weekday morning fallback uses 80% of the evening average without a top-up', () => {
  const prices = createPrices(weekday, { overnight: 0.10, midday: 0.60, evening: 0.50 });
  const plan = createPlan(createScriptContext(), prices, 50);

  assert.equal(plan.middayTopUpScheduled, false);
  assertPrice(plan.minDischargePrice, 0.4);
});

test('a full battery in the tomorrow plan does not count as a full midday charge', () => {
  const prices = createPrices(weekday, { midday: 0.30 });
  const plan = createPlan(createScriptContext(), prices, 100, weekday, false);

  assert.equal(plan.middayTopUpScheduled, false);
  assertPrice(plan.minDischargePrice, 0.325);
  assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
  assert.ok(plan.intervals.every(interval => interval.workMode !== 'ForceCharge'));
});

test('percentage spread passes but the minimum absolute spread rejects a top-up', () => {
  const prices = createPrices(weekday, { midday: 0.20, evening: 0.25 });
  const plan = createPlan(createScriptContext(), prices, 84.99);

  assert.equal(plan.middayTopUpScheduled, false);
  assert.notEqual(plan.middayWindow, null);
  assert.ok(plan.intervals.slice(40, 60).every(interval =>
    interval.workMode !== 'ForceCharge'));
});

test('a profitable top-up still schedules only its actual charging intervals', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, {
    overnight: 0.10,
    midday: 0.20,
    evening: 0.27
  });
  const middayPlan = createPlan(context, prices, 84.99);
  const tomorrowPlan = createPlan(context, prices, 100, weekday, false);

  assert.equal(middayPlan.middayTopUpScheduled, true);
  assertPrice(middayPlan.minDischargePrice, 0.148);
  assert.equal(middayPlan.requiredQuarters, 2);
  assert.deepEqual(
    Array.from(middayPlan.intervals.filter(interval => interval.workMode === 'ForceCharge'),
      interval => interval.clockIndex),
    [42, 43]
  );
  assertPrice(middayPlan.eveningDischargePrice, 0.20 / 0.85 + 0.035);
  assert.equal(tomorrowPlan.middayTopUpScheduled, true);
  assert.equal(tomorrowPlan.requiredQuarters, 0);
  assertPrice(tomorrowPlan.eveningDischargePrice, 0.20 / 0.85 + 0.035);
  assert.deepEqual(
    Array.from(tomorrowPlan.intervals.filter(interval => interval.workMode === 'ForceCharge'),
      interval => interval.clockIndex),
    [40, 41, 42, 43, 44]
  );
});

test('overnight midday top-up estimate scales to 60% of the full-charge window', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday, { midday: 0.10, evening: 0.30 });
  const configurations = [
    { batteryCapacityWh: 2400, forcePowerWatts: 1200, expectedTopUpQuarters: 5 },
    { batteryCapacityWh: 5120, forcePowerWatts: 2000, expectedTopUpQuarters: 7 },
    { batteryCapacityWh: 1, forcePowerWatts: 1200, expectedTopUpQuarters: 1 }
  ];

  configurations.forEach(configuration => {
    const { expectedTopUpQuarters, ...options } = configuration;
    const plan = createPlan(context, prices, 85, weekday, false, options);
    const forceChargeQuarters = plan.intervals.filter(
      interval => interval.workMode === 'ForceCharge'
    );

    assert.equal(plan.middayTopUpScheduled, true);
    assert.equal(forceChargeQuarters.length, expectedTopUpQuarters);
  });
});

test('the evening benchmark floor remains active above break-even cost', () => {
  const prices = createPrices(weekday, { overnight: 0.10, midday: 0.10, evening: 0.50 });
  const plan = createPlan(createScriptContext(), prices, 84.99);

  assert.equal(plan.middayTopUpScheduled, true);
  assertPrice(plan.eveningDischargePrice, 0.50 * 0.85);
});

test('negative evening references keep the minimum positive profit threshold', () => {
  const prices = createPrices(weekend, { overnight: -0.20, evening: -0.10 });
  const plan = createPlan(createScriptContext(), prices, 85, weekend);

  assert.equal(plan.middayTopUpScheduled, false);
  assertPrice(plan.eveningDischargePrice, 0.035);
});

test('a full battery without a top-up uses the strict weekend morning threshold', () => {
  const plan = createPlan(createScriptContext(), createPrices(weekend), 85, weekend);

  assertPrice(plan.minDischargePrice, 0.325);
  assertPrice(plan.eveningDischargePrice, 0.25 / 0.85 + 0.035);
  assert.equal(plan.eveningStartHour, 16);
});

test('required charge quarters scale with battery capacity and force power', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday);
  const configurations = [
    { batteryCapacityWh: 2400, forcePowerWatts: 1200, expectedQuarters: 8 },
    { batteryCapacityWh: 5120, forcePowerWatts: 2000, expectedQuarters: 11 }
  ];

  configurations.forEach(configuration => {
    const { expectedQuarters, ...options } = configuration;
    const plan = createPlan(context, prices, 10, weekday, false, options);
    assert.equal(plan.requiredQuarters, expectedQuarters);
  });
});

test('required charge quarters use remaining energy without double rounding', () => {
  const plan = createPlan(createScriptContext(), createPrices(weekday), 40, weekday, false, {
    batteryCapacityWh: 2110,
    forcePowerWatts: 1200
  });

  assert.equal(plan.requiredQuarters, 5);
});

test('minSocOnGrid does not change active required charge quarters', () => {
  const context = createScriptContext();
  const prices = createPrices(weekday);
  const battery = { batteryCapacityWh: 2110, forcePowerWatts: 1200 };
  const defaultReservePlan = createPlan(context, prices, 20, weekday, false, battery);
  const raisedReservePlan = createPlan(context, prices, 20, weekday, false, {
    ...battery,
    minSocOnGrid: 20
  });
  const maximumReservePlan = createPlan(context, prices, 20, weekday, false, {
    ...battery,
    minSocOnGrid: 100
  });

  assert.equal(defaultReservePlan.requiredQuarters, 7);
  assert.equal(raisedReservePlan.requiredQuarters, 7);
  assert.equal(maximumReservePlan.requiredQuarters, 7);
});

test('raising minSocOnGrid narrows the skipped-charge reference window', () => {
  const prices = createPrices(weekday).map(interval => ({
    ...interval,
    price: interval.clockIndex < 28
      ? (interval.clockIndex + 1) / 100
      : interval.price
  }));
  const battery = { batteryCapacityWh: 2110, forcePowerWatts: 1200 };
  const defaultReservePlan = createPlan(
    createScriptContext(),
    prices,
    85,
    weekday,
    false,
    battery
  );
  const raisedReservePlan = createPlan(
    createScriptContext(),
    prices,
    85,
    weekday,
    false,
    { ...battery, minSocOnGrid: 20 }
  );

  assert.equal(defaultReservePlan.requiredQuarters, 0);
  assert.equal(raisedReservePlan.requiredQuarters, 0);
  assertPrice(defaultReservePlan.averageChargePrice, 0.045);
  assertPrice(raisedReservePlan.averageChargePrice, 0.04);
});

test('a skipped charge uses a capacity-scaled full-charge reference window', () => {
  const prices = createPrices(weekday).map(interval => ({
    ...interval,
    price: interval.clockIndex < 28
      ? (interval.clockIndex + 1) / 100
      : interval.price
  }));
  const plan = createPlan(createScriptContext(), prices, 85, weekday, false, {
    batteryCapacityWh: 5120,
    forcePowerWatts: 2000
  });

  assert.equal(plan.requiredQuarters, 0);
  assertPrice(plan.averageChargePrice, 0.06);
});

test('the schedule log still says no top-up is scheduled for a full battery', () => {
  const logs = [];
  const writes = [];
  const reportedMaxGroupCount = 96;
  let lockReleased = false;
  const properties = {
    FOX_API_KEY: 'test-key',
    FOX_DEVICE_SN: 'test-device',
    FOX_FD_POWER_W: '1200',
    FOX_BATTERY_CAPACITY_WH: '2400'
  };
  const context = createScriptContext({
    LockService: {
      getScriptLock: () => ({
        tryLock: timeout => {
          assert.equal(timeout, 30000);
          return true;
        },
        releaseLock: () => {
          lockReleased = true;
        }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: name => properties[name] ?? null })
    },
    Logger: { log: message => logs.push(message) }
  });
  context.getFoxBatteryTimeZone = () => 'UTC';
  context.getFoxTodayBounds = () => ({ date: '2026-11-25', start: weekday });
  context.fetchFoxEnergyZeroPrices = () => createPrices(weekday);
  context.getFoxBatterySoc = () => 85;
  context.foxApiPost = (endpoint, apiKey, payload) => {
    if (endpoint === '/op/v3/device/scheduler/get') {
      return {
        maxGroupCount: reportedMaxGroupCount,
        properties: { workmode: { enumList: ['SelfUse', 'Backup', 'ForceCharge'] } }
      };
    }
    assert.equal(endpoint, '/op/v3/device/scheduler/enable');
    writes.push(payload);
    return {};
  };

  context.updateFoxChargeSchedule(true);

  assert.equal(lockReleased, true);
  assert.equal(writes.length, 1);
  assert.ok(writes[0].groups.every(group => group.workMode !== 'ForceCharge'));
  assert.equal(logs.length, 1);
  assert.ok(logs[0].includes(`/${reportedMaxGroupCount} group(s)`));
  assert.equal(writes[0].groups[0].extraParam.minSocOnGrid, 10);
  assert.match(logs[0], /morning discharge threshold 0\.3250 EUR\/kWh/);
  assert.match(logs[0], /after-17:00 threshold 0\.3291 EUR\/kWh/);
  assert.match(logs[0], /midday top-up not scheduled; next-day replacement not applicable\.$/);

  properties.FOX_MIN_SOC_ON_GRID = '20';
  context.updateFoxChargeSchedule(true);
  assert.equal(writes[1].groups[0].extraParam.minSocOnGrid, 20);
});

test('an invalid configured grid SoC reserve rejects the schedule update', () => {
  for (const minSocOnGrid of ['', '9', '100.1', '101', 'Infinity', 'NaN']) {
    const properties = {
      FOX_API_KEY: 'test-key',
      FOX_DEVICE_SN: 'test-device',
      FOX_FD_POWER_W: '1200',
      FOX_BATTERY_CAPACITY_WH: '2400',
      FOX_MIN_SOC_ON_GRID: minSocOnGrid
    };
    const context = createScriptContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {}
        })
      },
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: name => properties[name] ?? null })
      }
    });
    context.getFoxBatteryTimeZone = () => 'UTC';

    assert.throws(
      () => context.updateFoxChargeSchedule(false),
      /FOX_MIN_SOC_ON_GRID must be an integer from 10 to 100/
    );
  }
});

test('a missing or invalid battery capacity rejects the schedule update', () => {
  for (const batteryCapacity of [null, '', '0', '-2400', 'Infinity', 'NaN']) {
    const properties = {
      FOX_API_KEY: 'test-key',
      FOX_DEVICE_SN: 'test-device',
      FOX_FD_POWER_W: '1200',
      FOX_BATTERY_CAPACITY_WH: batteryCapacity
    };
    const context = createScriptContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {}
        })
      },
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: name => properties[name] ?? null })
      }
    });
    context.getFoxBatteryTimeZone = () => 'UTC';

    assert.throws(
      () => context.updateFoxChargeSchedule(false),
      /FOX_BATTERY_CAPACITY_WH must be set .* positive finite number/
    );
  }
});

test('schedule failures send optional email without masking the original error', () => {
  const cases = [
    { middayOnly: true, mode: 'midday', date: '2026-11-25', mailFails: false },
    { middayOnly: false, mode: 'tomorrow', date: '2026-11-26', mailFails: true },
    {
      middayOnly: false,
      afternoonOnly: true,
      mode: 'afternoon',
      date: '2026-11-25',
      mailFails: false
    }
  ];

  cases.forEach(testCase => {
    const emails = [];
    const logs = [];
    const properties = {
      FOX_API_KEY: 'test-key',
      FOX_DEVICE_SN: 'test-device',
      FOX_FD_POWER_W: '1200',
      FOX_BATTERY_CAPACITY_WH: 'invalid',
      ALERT_EMAIL: ' alerts@example.test '
    };
    const context = createScriptContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {}
        })
      },
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: name => properties[name] ?? null })
      },
      MailApp: {
        sendEmail: (recipient, subject, body) => {
          emails.push({ recipient, subject, body });
          if (testCase.mailFails) {
            throw new Error('mail unavailable');
          }
        }
      },
      Logger: { log: message => logs.push(message) }
    });
    context.getFoxBatteryTimeZone = () => 'UTC';
    context.getFoxTodayBounds = () => ({ date: '2026-11-25' });
    context.getFoxTomorrowBounds = () => ({ date: '2026-11-26' });

    assert.throws(
      () => context.updateFoxChargeSchedule(
        testCase.middayOnly,
        testCase.afternoonOnly
      ),
      /FOX_BATTERY_CAPACITY_WH must be set .* positive finite number/
    );
    assert.equal(emails.length, 1);
    assert.equal(emails[0].recipient, 'alerts@example.test');
    assert.match(emails[0].subject, new RegExp(testCase.mode));
    assert.match(emails[0].body, new RegExp(`Run mode: ${testCase.mode}`));
    assert.match(emails[0].body, new RegExp(`Target date: ${testCase.date}`));
    assert.match(
      emails[0].body,
      /Error: FOX_BATTERY_CAPACITY_WH must be set .* positive finite number/
    );
    if (testCase.mailFails) {
      assert.match(logs[0], /Could not send the Fox ESS failure notification email/);
    }
  });
});

test('afternoon run retries cleanly when both sources lack tomorrow prices', () => {
  const fetchedDates = [];
  const emails = [];
  const logs = [];
  const createdTriggers = [];
  let nextTriggerId = 1;
  const unavailableError = new Error(
    'EnergyZero has not yet published all prices for 2026-11-26; ' +
    'the Fox ESS schedule was not updated. Energy-Charts fallback also failed: no content available.'
  );
  const setup = createScheduleContext({
    propertyValues: { ALERT_EMAIL: 'alerts@example.test' },
    tomorrowPriceError: unavailableError,
    onFetchPrices: dayBounds => fetchedDates.push(dayBounds.date)
  });
  setup.context.MailApp = {
    sendEmail: (...args) => emails.push(args)
  };
  setup.context.Logger = { log: message => logs.push(message) };
  setup.context.ScriptApp = {
    getProjectTriggers: () => createdTriggers,
    deleteTrigger: trigger => {
      const index = createdTriggers.indexOf(trigger);
      if (index >= 0) {
        createdTriggers.splice(index, 1);
      }
    },
    newTrigger: handler => {
      const trigger = {
        handler,
        getUniqueId: () => trigger.id
      };
      const builder = {
        timeBased: () => builder,
        after: delay => { trigger.delay = delay; return builder; },
        create: () => {
          trigger.id = `retry-${nextTriggerId++}`;
          createdTriggers.push(trigger);
          return trigger;
        }
      };
      return builder;
    }
  };

  assert.doesNotThrow(() => setup.context.syncFoxESSForAfternoon());

  assert.deepEqual(fetchedDates, ['2026-11-25', '2026-11-26']);
  assert.deepEqual(setup.writes, []);
  assert.deepEqual(emails, []);
  assert.ok(createdTriggers.some(trigger =>
    trigger.handler === 'retryFoxESSAfternoonPrices' &&
    trigger.delay === 10 * 60 * 1000
  ));
  const retryState = JSON.parse(setup.properties.FOX_AFTERNOON_PRICE_RETRY_STATE);
  assert.ok(retryState.deadline - Date.now() > 2 * 60 * 60 * 1000);
  assert.ok(retryState.deadline - Date.now() <= 3 * 60 * 60 * 1000);
  assert.ok(logs.some(message =>
    /Warning: EnergyZero has not yet published all prices/.test(message)
  ));
  assert.ok(logs.some(message =>
    /retrying the Fox ESS afternoon update in approximately 10 minutes/.test(message)
  ));
});

test('afternoon retry expiry clears its pending trigger and retry state', () => {
  const setup = createScheduleContext({
    propertyValues: {
      FOX_AFTERNOON_PRICE_RETRY_STATE: JSON.stringify({
        date: '2026-11-26',
        deadline: 0,
        triggerId: 'expired-retry'
      })
    }
  });
  const trigger = { getUniqueId: () => 'expired-retry' };
  const deleted = [];
  setup.context.ScriptApp = {
    getProjectTriggers: () => [trigger],
    deleteTrigger: item => deleted.push(item)
  };

  setup.context.retryFoxESSAfternoonPrices();

  assert.deepEqual(deleted, [trigger]);
  assert.equal(setup.properties.FOX_AFTERNOON_PRICE_RETRY_STATE, undefined);
  assert.equal(setup.writes.length, 0);
});

test('afternoon retry state clears when tomorrow prices are published', () => {
  const setup = createScheduleContext({
    propertyValues: {
      FOX_AFTERNOON_PRICE_RETRY_STATE: JSON.stringify({
        date: '2026-11-26',
        deadline: Date.now() + 60 * 60 * 1000,
        triggerId: 'pending-retry'
      })
    }
  });
  const trigger = { getUniqueId: () => 'pending-retry' };
  const deleted = [];
  setup.context.ScriptApp = {
    getProjectTriggers: () => [trigger],
    deleteTrigger: item => deleted.push(item)
  };

  setup.context.syncFoxESSForAfternoon();

  assert.deepEqual(deleted, [trigger]);
  assert.equal(setup.properties.FOX_AFTERNOON_PRICE_RETRY_STATE, undefined);
  assert.equal(setup.writes.length, 1);
});

test('afternoon trigger replaces old afternoon handlers and installs at 16:00', () => {
  const deleted = [];
  const created = [];
  const trigger = handler => ({ getHandlerFunction: () => handler });
  const existing = [trigger('syncFoxESSForAfternoon'), trigger('unrelatedHandler')];
  const context = createScriptContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => null,
        deleteProperty: () => {}
      })
    },
    ScriptApp: {
      getProjectTriggers: () => existing,
      deleteTrigger: item => deleted.push(item.getHandlerFunction()),
      newTrigger: handler => {
        const schedule = { handler };
        created.push(schedule);
        const builder = {
          timeBased: () => builder,
          everyDays: () => builder,
          atHour: hour => { schedule.hour = hour; return builder; },
          nearMinute: minute => { schedule.minute = minute; return builder; },
          inTimezone: zone => { schedule.zone = zone; return builder; },
          create: () => schedule
        };
        return builder;
      }
    },
    Logger: { log: () => {} }
  });
  context.getFoxBatteryTimeZone = () => 'Europe/Amsterdam';

  context.installFoxBatteryTrigger();

  assert.deepEqual(deleted, ['syncFoxESSForAfternoon']);
  assert.ok(created.some(schedule =>
    schedule.handler === 'syncFoxESSForMidday' &&
    schedule.hour === 10 &&
    schedule.minute === 15
  ));
  assert.ok(created.some(schedule =>
    schedule.handler === 'syncFoxESSForTomorrow' &&
    schedule.hour === 23
  ));
  assert.ok(created.some(schedule =>
    schedule.handler === 'syncFoxESSForAfternoon' &&
    schedule.hour === 16 &&
    schedule.minute === 0 &&
    schedule.zone === 'Europe/Amsterdam'
  ));
});

test('authorizeAndTestAlert sends a test email to the configured recipient', () => {
  const emails = [];
  const logs = [];
  const context = createScriptContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: name => {
        assert.equal(name, 'ALERT_EMAIL');
        return ' alerts@example.test ';
      } })
    },
    MailApp: {
      sendEmail: (...args) => emails.push(args)
    },
    Logger: { log: message => logs.push(message) }
  });

  context.authorizeAndTestAlert();

  assert.deepEqual(emails, [[
    'alerts@example.test',
    'Fox ESS alert test',
    'This is a test alert email from your Fox ESS battery schedule script.'
  ]]);
  assert.match(logs[0], /Sent test alert email to alerts@example\.test/);
});

test('authorizeAndTestAlert logs when ALERT_EMAIL is unset without sending', () => {
  const logs = [];
  const context = createScriptContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => '  ' })
    },
    MailApp: {
      sendEmail: () => assert.fail('No test email should be sent')
    },
    Logger: { log: message => logs.push(message) }
  });

  context.authorizeAndTestAlert();

  assert.match(logs[0], /Script authorization is complete/);
  assert.match(logs[0], /No test email was sent because ALERT_EMAIL is unset/);
});

test('a locked schedule update logs a warning and returns without processing', () => {
  const logs = [];
  let processingStarted = false;
  const context = createScriptContext({
    LockService: {
      getScriptLock: () => ({
        tryLock: timeout => {
          assert.equal(timeout, 30000);
          return false;
        },
        releaseLock: () => assert.fail('A lock that was not acquired must not be released')
      })
    },
    Logger: { log: message => logs.push(message) }
  });
  context.getFoxBatteryTimeZone = () => {
    processingStarted = true;
  };

  assert.doesNotThrow(() => context.updateFoxChargeSchedule(false));

  assert.equal(processingStarted, false);
  assert.match(logs[0], /Warning: Fox ESS schedule update skipped/);
});

test('a locked afternoon retry schedules another retry within the original window', () => {
  const setup = createScheduleContext({
    propertyValues: {
      FOX_AFTERNOON_PRICE_RETRY_STATE: JSON.stringify({
        date: '2026-11-26',
        deadline: Date.now() + 30 * 60 * 1000,
        triggerId: 'already-fired'
      })
    }
  });
  const createdTriggers = [];
  setup.context.LockService = {
    getScriptLock: () => ({ tryLock: () => false })
  };
  setup.context.ScriptApp = {
    getProjectTriggers: () => createdTriggers,
    newTrigger: handler => {
      const trigger = {
        handler,
        getUniqueId: () => trigger.id
      };
      const builder = {
        timeBased: () => builder,
        after: delay => { trigger.delay = delay; return builder; },
        create: () => {
          trigger.id = 'next-retry';
          createdTriggers.push(trigger);
          return trigger;
        }
      };
      return builder;
    }
  };

  setup.context.updateFoxChargeSchedule(false, true);

  assert.equal(createdTriggers.length, 1);
  assert.equal(createdTriggers[0].handler, 'retryFoxESSAfternoonPrices');
  assert.equal(createdTriggers[0].delay, 10 * 60 * 1000);
});

test('the script lock is released when schedule processing throws', () => {
  let lockReleased = false;
  const context = createScriptContext({
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {
          lockReleased = true;
        }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => null })
    },
    Logger: { log: () => {} }
  });
  context.getFoxBatteryTimeZone = () => {
    throw new Error('test failure');
  };

  assert.throws(() => context.updateFoxChargeSchedule(false), /test failure/);
  assert.equal(lockReleased, true);
});

function makePriceApiResponse(status, body) {
  return {
    getResponseCode: () => status,
    getContentText: () => typeof body === 'string' ? body : JSON.stringify(body)
  };
}

function createEnergyChartsFetchContext({
  energyZeroResponse,
  energyChartsResponse,
  sleep = () => {}
}) {
  const requests = [];
  const logs = [];
  const context = createScriptContext({
    UrlFetchApp: {
      fetch: url => {
        requests.push(url);
        return url.startsWith('https://public.api.energyzero.nl/')
          ? energyZeroResponse
          : energyChartsResponse;
      }
    },
    Utilities: { sleep },
    Logger: { log: message => logs.push(message) }
  });
  return { context, requests, logs };
}

function makeEnergyZeroPrices(start, count = 96) {
  return {
    base: Array.from({ length: count }, (_, index) => {
      const intervalStart = new Date(start.getTime() + index * 15 * 60 * 1000);
      return {
        start: intervalStart.toISOString(),
        end: new Date(intervalStart.getTime() + 15 * 60 * 1000).toISOString(),
        price: { value: '0.2' }
      };
    })
  };
}

test('Fox fetch falls back from an unpublished EnergyZero day and converts EUR/MWh', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(
      404,
      'prices do not span the whole requested date'
    ),
    energyChartsResponse: makePriceApiResponse(
      200,
      energyChartsResponse(start, end, 900, 123.45)
    )
  });

  const intervals = setup.context.fetchFoxEnergyZeroPrices({
    date: '2026-12-19',
    apiDate: '19-12-2026',
    start,
    end
  });

  assert.equal(setup.requests.length, 2);
  assert.ok(setup.requests[0].startsWith('https://public.api.energyzero.nl/'));
  assert.ok(setup.requests[1].startsWith('https://api.energy-charts.info/price?bzn=NL'));
  assert.equal(intervals.length, 96);
  assert.equal(intervals[0].price, 0.12345);
  assert.equal(intervals[95].end.getTime(), end.getTime());
  assert.ok(setup.logs.some(message =>
    /fetched fallback prices from Energy-Charts/.test(message)
  ));
});

test('Fox fetch expands hourly Energy-Charts values into 15-minute intervals', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(
      404,
      'prices do not span the whole requested date'
    ),
    energyChartsResponse: makePriceApiResponse(
      200,
      energyChartsResponse(start, end, 3600, 100)
    )
  });

  const intervals = setup.context.fetchFoxEnergyZeroPrices({
    date: '2026-12-19',
    apiDate: '19-12-2026',
    start,
    end
  });

  assert.equal(intervals.length, 96);
  assert.equal(intervals[0].price, 0.1);
  assert.equal(intervals[1].start.getTime(), intervals[0].end.getTime());
});

test('Fox hourly fallback covers the full 25-hour autumn clock-change day', () => {
  const start = new Date('2026-10-24T22:00:00.000Z');
  const end = new Date('2026-10-25T23:00:00.000Z');
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(
      404,
      'prices do not span the whole requested date'
    ),
    energyChartsResponse: makePriceApiResponse(
      200,
      energyChartsResponse(start, end, 3600, 100)
    )
  });

  const intervals = setup.context.fetchFoxEnergyZeroPrices({
    date: '2026-10-25',
    apiDate: '25-10-2026',
    start,
    end
  });

  assert.equal(intervals.length, 100);
  assert.equal(intervals[0].start.getTime(), start.getTime());
  assert.equal(intervals.at(-1).end.getTime(), end.getTime());
});

test('Fox fetch falls back when EnergyZero returns an incomplete day', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(200, makeEnergyZeroPrices(start, 95)),
    energyChartsResponse: makePriceApiResponse(
      200,
      energyChartsResponse(start, end, 900, 100)
    )
  });

  const intervals = setup.context.fetchFoxEnergyZeroPrices({
    date: '2026-12-19',
    apiDate: '19-12-2026',
    start,
    end
  });

  assert.equal(setup.requests.length, 2);
  assert.equal(intervals.length, 96);
});

test('Fox fetch rejects an incomplete Energy-Charts fallback day', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(
      404,
      'prices do not span the whole requested date'
    ),
    energyChartsResponse: makePriceApiResponse(
      200,
      energyChartsResponse(start, end, 900, 100, 95)
    )
  });

  assert.throws(
    () => setup.context.fetchFoxEnergyZeroPrices({
      date: '2026-12-19',
      apiDate: '19-12-2026',
      start,
      end
    }),
    /Energy-Charts API did not return a complete price day/
  );
});

test('Fox fetch does not fall back for an EnergyZero server error', () => {
  const attempts = [];
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(500, 'server error'),
    energyChartsResponse: makePriceApiResponse(200, '{}')
  });
  setup.context.UrlFetchApp.fetch = url => {
    attempts.push(url);
    return makePriceApiResponse(500, 'server error');
  };
  const start = new Date('2026-12-19T00:00:00.000Z');

  assert.throws(
    () => setup.context.fetchFoxEnergyZeroPrices({
      date: '2026-12-19',
      apiDate: '19-12-2026',
      start,
      end: new Date(start.getTime() + 24 * 60 * 60 * 1000)
    }),
    /EnergyZero API returned HTTP 500/
  );
  assert.equal(attempts.length, 3);
  assert.ok(attempts.every(url => url.startsWith('https://public.api.energyzero.nl/')));
});

test('Fox fetch reports both sources unavailable when the fallback also has no data', () => {
  const setup = createEnergyChartsFetchContext({
    energyZeroResponse: makePriceApiResponse(
      404,
      'prices do not span the whole requested date'
    ),
    energyChartsResponse: makePriceApiResponse(404, 'no content available')
  });
  const start = new Date('2026-12-19T00:00:00.000Z');

  assert.throws(
    () => setup.context.fetchFoxEnergyZeroPrices({
      date: '2026-12-19',
      apiDate: '19-12-2026',
      start,
      end: new Date(start.getTime() + 24 * 60 * 60 * 1000)
    }),
    error => {
      assert.match(error.message, /EnergyZero has not yet published all prices/);
      assert.match(error.message, /Energy-Charts fallback also failed/);
      return true;
    }
  );
  assert.equal(setup.requests.length, 2);
});

test('Fox afternoon schedules retry only after EnergyZero and Energy-Charts both fail', () => {
  const setup = createScheduleContext();
  const requests = [];
  const createdTriggers = [];
  const emails = [];
  setup.context.fetchFoxEnergyZeroPrices = dayBounds => {
    if (dayBounds.date === '2026-11-25') {
      return setup.prices;
    }
    return setup.actualEnergyZeroPriceFetcher(dayBounds);
  };
  setup.context.getFoxTomorrowBounds = () => ({
    date: '2026-11-26',
    apiDate: '26-11-2026',
    start: weekday,
    end: new Date(weekday.getTime() + 24 * 60 * 60 * 1000)
  });
  setup.context.UrlFetchApp = {
    fetch: url => {
      requests.push(url);
      return url.startsWith('https://public.api.energyzero.nl/')
        ? makePriceApiResponse(404, 'prices do not span the whole requested date')
        : makePriceApiResponse(404, 'no content available');
    }
  };
  setup.context.ScriptApp = {
    getProjectTriggers: () => createdTriggers,
    deleteTrigger: trigger => {
      const index = createdTriggers.indexOf(trigger);
      if (index >= 0) {
        createdTriggers.splice(index, 1);
      }
    },
    newTrigger: handler => {
      const trigger = {
        handler,
        getUniqueId: () => trigger.id
      };
      const builder = {
        timeBased: () => builder,
        after: delay => { trigger.delay = delay; return builder; },
        create: () => {
          trigger.id = 'fallback-retry';
          createdTriggers.push(trigger);
          return trigger;
        }
      };
      return builder;
    }
  };
  setup.context.MailApp = {
    sendEmail: (...args) => emails.push(args)
  };

  setup.context.syncFoxESSForAfternoon();

  assert.equal(requests.length, 2);
  assert.ok(requests[0].startsWith('https://public.api.energyzero.nl/'));
  assert.ok(requests[1].startsWith('https://api.energy-charts.info/price?bzn=NL'));
  assert.equal(createdTriggers.length, 1);
  assert.equal(createdTriggers[0].delay, 10 * 60 * 1000);
  assert.equal(setup.writes.length, 0);
  assert.deepEqual(emails, []);
});

test('fetchFoxWithRetry retries transient HTTP responses with exponential backoff', () => {
  for (const status of [408, 429, 500, 502, 503, 504]) {
    let attempts = 0;
    const delays = [];
    const logs = [];
    const context = createScriptContext({
      UrlFetchApp: {
        fetch: () => {
          attempts++;
          const responseStatus = attempts === 1 ? status : 200;
          return { getResponseCode: () => responseStatus };
        }
      },
      Utilities: { sleep: delayMs => delays.push(delayMs) },
      Logger: { log: message => logs.push(message) }
    });

    const response = context.fetchFoxWithRetry('https://example.test', {}, 3, 100);

    assert.equal(response.getResponseCode(), 200);
    assert.equal(attempts, 2);
    assert.deepEqual(delays, [100]);
    assert.match(logs[0], /attempt 2 of 3/);
  }
});

test('fetchFoxWithRetry retries network exceptions and rethrows after the final attempt', () => {
  let attempts = 0;
  const delays = [];
  const context = createScriptContext({
    UrlFetchApp: {
      fetch: () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('network failure');
        }
        return { getResponseCode: () => 200 };
      }
    },
    Utilities: { sleep: delayMs => delays.push(delayMs) },
    Logger: { log: () => {} }
  });

  assert.equal(context.fetchFoxWithRetry('https://example.test', {}, 3, 100)
    .getResponseCode(), 200);
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [100, 200]);

  let failedAttempts = 0;
  const failedDelays = [];
  const failedContext = createScriptContext({
    UrlFetchApp: {
      fetch: () => {
        failedAttempts++;
        throw new Error('network failure');
      }
    },
    Utilities: { sleep: delayMs => failedDelays.push(delayMs) },
    Logger: { log: () => {} }
  });
  assert.throws(
    () => failedContext.fetchFoxWithRetry('https://example.test', {}, 2, 100),
    /network failure/
  );
  assert.equal(failedAttempts, 2);
  assert.deepEqual(failedDelays, [100]);
});

test('fetchFoxWithRetry does not retry non-transient HTTP responses', () => {
  for (const status of [400, 401, 403, 404]) {
    let attempts = 0;
    const context = createScriptContext({
      UrlFetchApp: {
        fetch: () => {
          attempts++;
          return { getResponseCode: () => status };
        }
      },
      Utilities: { sleep: () => assert.fail('A permanent response must not be retried') },
      Logger: { log: () => assert.fail('A permanent response must not be logged as a retry') }
    });

    assert.equal(context.fetchFoxWithRetry('https://example.test', {}).getResponseCode(), status);
    assert.equal(attempts, 1);
  }
});
