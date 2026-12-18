'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'CheapEnergyCalendar.gs'), 'utf8');

function createCalendarContext({
  properties = {},
  responseCode = 404,
  responseText,
  energyChartsResponseCode = 404,
  energyChartsResponseText = 'no content available'
} = {}) {
  const triggers = [];
  const logs = [];
  const createdEvents = [];
  const requests = [];
  const calendar = {
    getEvents: () => [],
    createEvent: (...args) => {
      createdEvents.push(args);
      return { setColor: () => {} };
    }
  };
  let nextTriggerId = 1;
  const scriptProperties = {
    getProperty(name) {
      return Object.prototype.hasOwnProperty.call(properties, name)
        ? properties[name]
        : null;
    },
    setProperty(name, value) {
      properties[name] = value;
    },
    deleteProperty(name) {
      delete properties[name];
    }
  };
  const context = vm.createContext({
    CalendarApp: {
      EventColor: { PALE_GREEN: 'green', BLUE: 'blue' },
      getCalendarsByName: () => [calendar]
    },
    PropertiesService: { getScriptProperties: () => scriptProperties },
    Utilities: {
      formatDate(date, timeZone, format) {
        assert.equal(timeZone, 'UTC');
        if (format === 'yyyy-MM-dd') {
          return date.toISOString().slice(0, 10);
        }
        if (format === 'dd-MM-yyyy') {
          return date.toISOString().slice(0, 10).split('-').reverse().join('-');
        }
        throw new Error(`Unexpected date format: ${format}`);
      },
      parseDate(value, timeZone) {
        assert.equal(timeZone, 'UTC');
        return new Date(`${value.replace(' ', 'T')}Z`);
      }
    },
    UrlFetchApp: {
      fetch: url => {
        requests.push(url);
        const isEnergyZero = url.startsWith(
          'https://public.api.energyzero.nl/public/v1/prices'
        );
        return {
          getResponseCode: () => isEnergyZero ? responseCode : energyChartsResponseCode,
          getContentText: () => isEnergyZero
            ? responseText || 'Prices do not span the whole requested date'
            : energyChartsResponseText
        };
      }
    },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      deleteTrigger: trigger => {
        const index = triggers.indexOf(trigger);
        if (index >= 0) {
          triggers.splice(index, 1);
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
            triggers.push(trigger);
            return trigger;
          }
        };
        return builder;
      }
    },
    Logger: { log: message => logs.push(message) }
  });
  vm.runInContext(source, context, { filename: 'CheapEnergyCalendar.gs' });
  return { context, properties, triggers, logs, createdEvents, requests };
}

function energyChartsPayload(start, end, intervalSeconds, price = 100, count = Infinity) {
  const unix_seconds = [];
  const priceValues = [];
  for (let timestamp = start.getTime() / 1000;
       timestamp < end.getTime() / 1000 && unix_seconds.length < count;
       timestamp += intervalSeconds) {
    unix_seconds.push(timestamp);
    priceValues.push(price);
  }
  return JSON.stringify({ unix_seconds, price: priceValues, unit: 'EUR / MWh' });
}

test('calendar leaves events untouched and retries unpublished prices after ten minutes', () => {
  const setup = createCalendarContext({ properties: { SCRIPT_TIME_ZONE: 'UTC' } });

  assert.doesNotThrow(() => setup.context.scheduleCheapestElectricity());

  assert.equal(setup.triggers.length, 1);
  assert.equal(setup.triggers[0].handler, 'retryCalendarPrices');
  assert.equal(setup.triggers[0].delay, 10 * 60 * 1000);
  const retryState = JSON.parse(setup.properties.CALENDAR_PRICE_RETRY_STATE);
  assert.ok(retryState.deadline - Date.now() > 2 * 60 * 60 * 1000);
  assert.ok(retryState.deadline - Date.now() <= 3 * 60 * 60 * 1000);
  assert.equal(setup.requests.length, 2);
  assert.ok(setup.logs.some(message => /retrying in approximately 10 minutes/.test(message)));

  setup.context.scheduleCheapestElectricity();
  assert.equal(setup.triggers.length, 1);
});

test('calendar uses a complete Energy-Charts fallback after EnergyZero unpublished 404', () => {
  const now = new Date();
  const start = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  ));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createCalendarContext({
    properties: { SCRIPT_TIME_ZONE: 'UTC', CALENDAR_NAME: 'Home' },
    energyChartsResponseCode: 200,
    energyChartsResponseText: energyChartsPayload(start, end, 900, 123.45)
  });

  setup.context.scheduleCheapestElectricity();

  assert.equal(setup.requests.length, 2);
  assert.ok(setup.requests[1].startsWith('https://api.energy-charts.info/price?bzn=NL'));
  assert.ok(setup.createdEvents.length > 0);
  assert.ok(setup.createdEvents.every(event =>
    event[3].description.includes(
      'Bron: Energy-Charts API (fallback, marktprijs, exclusief btw).'
    )
  ));
  assert.equal(setup.properties.CALENDAR_PRICE_RETRY_STATE, undefined);
  assert.ok(setup.logs.some(message =>
    /fetched fallback prices from Energy-Charts/.test(message)
  ));
});

test('calendar expands hourly Energy-Charts prices into quarter-hour intervals', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date('2026-12-20T00:00:00.000Z');
  const setup = createCalendarContext({
    energyChartsResponseCode: 200,
    energyChartsResponseText: energyChartsPayload(start, end, 3600, 100)
  });

  const intervals = setup.context.fetchCalendarEnergyChartsPrices({
    date: '2026-12-19',
    start,
    end
  });

  assert.equal(intervals.length, 96);
  assert.equal(intervals[0].price, 0.1);
  assert.equal(intervals[1].start.getTime(), intervals[0].end.getTime());
  assert.equal(intervals[95].end.getTime(), end.getTime());
});

test('calendar hourly fallback covers the full 25-hour autumn clock-change day', () => {
  const start = new Date('2026-10-24T22:00:00.000Z');
  const end = new Date('2026-10-25T23:00:00.000Z');
  const setup = createCalendarContext({
    energyChartsResponseCode: 200,
    energyChartsResponseText: energyChartsPayload(start, end, 3600, 100)
  });

  const intervals = setup.context.fetchCalendarEnergyChartsPrices({
    date: '2026-10-25',
    start,
    end
  });

  assert.equal(intervals.length, 100);
  assert.equal(intervals[0].start.getTime(), start.getTime());
  assert.equal(intervals.at(-1).end.getTime(), end.getTime());
});

test('calendar retries if the Energy-Charts fallback day is incomplete', () => {
  const start = new Date('2026-12-19T00:00:00.000Z');
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const setup = createCalendarContext({
    properties: { SCRIPT_TIME_ZONE: 'UTC' },
    energyChartsResponseCode: 200,
    energyChartsResponseText: energyChartsPayload(start, end, 900, 100, 95)
  });

  assert.doesNotThrow(() => setup.context.scheduleCheapestElectricity());

  assert.equal(setup.triggers.length, 1);
  assert.equal(setup.createdEvents.length, 0);
  assert.ok(setup.logs.some(message => /Energy-Charts fallback failed/.test(message)));
});

test('calendar falls back when EnergyZero returns an incomplete day', () => {
  const now = new Date();
  const start = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  ));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const incompleteBase = Array.from({ length: 95 }, (_, index) => {
    const intervalStart = new Date(start.getTime() + index * 15 * 60 * 1000);
    return {
      start: intervalStart.toISOString(),
      end: new Date(intervalStart.getTime() + 15 * 60 * 1000).toISOString(),
      price: { value: '0.2' }
    };
  });
  const setup = createCalendarContext({
    properties: { SCRIPT_TIME_ZONE: 'UTC', CALENDAR_NAME: 'Home' },
    responseCode: 200,
    responseText: JSON.stringify({ base: incompleteBase }),
    energyChartsResponseCode: 200,
    energyChartsResponseText: energyChartsPayload(start, end, 900, 100)
  });

  setup.context.scheduleCheapestElectricity();

  assert.equal(setup.requests.length, 2);
  assert.ok(setup.createdEvents.length > 0);
});

test('calendar does not fall back for EnergyZero server errors', () => {
  const setup = createCalendarContext({
    properties: { SCRIPT_TIME_ZONE: 'UTC' },
    responseCode: 500,
    responseText: 'server unavailable'
  });

  assert.throws(
    () => setup.context.scheduleCheapestElectricity(),
    /EnergyZero API returned HTTP 500/
  );
  assert.equal(setup.requests.length, 1);
  assert.equal(setup.triggers.length, 0);
});

test('calendar clears retry state after tomorrow prices are published', () => {
  const today = new Date();
  const tomorrow = new Date(Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate() + 1
  ));
  const tomorrowDate = tomorrow.toISOString().slice(0, 10);
  const records = Array.from({ length: 96 }, (_, index) => {
    const start = new Date(tomorrow.getTime() + index * 15 * 60 * 1000);
    return {
      start: start.toISOString(),
      end: new Date(start.getTime() + 15 * 60 * 1000).toISOString(),
      price: { value: '0.25' }
    };
  });
  const setup = createCalendarContext({
    properties: {
      SCRIPT_TIME_ZONE: 'UTC',
      CALENDAR_NAME: 'Home',
      CALENDAR_PRICE_RETRY_STATE: JSON.stringify({
        date: tomorrowDate,
        deadline: Date.now() + 60 * 60 * 1000,
        triggerId: 'pending-retry'
      })
    },
    responseCode: 200,
    responseText: JSON.stringify({ base: records })
  });
  const trigger = { getUniqueId: () => 'pending-retry' };
  setup.triggers.push(trigger);

  setup.context.scheduleCheapestElectricity();

  assert.equal(setup.properties.CALENDAR_PRICE_RETRY_STATE, undefined);
  assert.deepEqual(setup.triggers, []);
  assert.ok(setup.createdEvents.length > 0);
});

test('calendar retry expiry deletes its pending trigger and stops retrying', () => {
  const setup = createCalendarContext({
    properties: {
      CALENDAR_PRICE_RETRY_STATE: JSON.stringify({
        date: '2026-11-26',
        deadline: 0,
        triggerId: 'expired-retry'
      })
    }
  });
  const trigger = { getUniqueId: () => 'expired-retry' };
  setup.triggers.push(trigger);

  setup.context.retryCalendarPrices();

  assert.deepEqual(setup.triggers, []);
  assert.equal(setup.properties.CALENDAR_PRICE_RETRY_STATE, undefined);
  assert.ok(setup.logs.some(message => /remained unavailable for three hours/.test(message)));
});
