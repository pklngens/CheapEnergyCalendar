const FOX_SYNC_TRIGGER_HOUR = 23;
const FOX_MIDDAY_TRIGGER_HOUR = 10;
const FOX_AFTERNOON_TRIGGER_HOUR = 16;
const FOX_BASE_URL = 'https://www.foxesscloud.com';
const FOX_PRICE_API_URL = 'https://public.api.energyzero.nl/public/v1/prices';
const FOX_ENERGY_CHARTS_PRICE_API_URL = 'https://api.energy-charts.info/price';
const FOX_ENERGY_CHARTS_BIDDING_ZONE = 'NL';
const FOX_PRICE_INTERVAL_MINUTES = 15;
const FOX_PRICE_RETRY_INTERVAL_MS = 10 * 60 * 1000;
const FOX_PRICE_RETRY_WINDOW_MS = 3 * 60 * 60 * 1000;
const FOX_AFTERNOON_RETRY_STATE_PROPERTY = 'FOX_AFTERNOON_PRICE_RETRY_STATE';
const FOX_AFTERNOON_RETRY_HANDLER = 'retryFoxESSAfternoonPrices';
const FOX_STORED_PRICE_PROPERTY = 'LAST_CHARGE_AVG_PRICE_EUR';
const FOX_RETRYABLE_HTTP_STATUSES = [408, 429, 500, 502, 503, 504];
// Compared against all-in consumer prices, including fees, taxes, and VAT.
const FOX_NEGATIVE_PRICE_CHARGE_THRESHOLD_EUR = 0;
const FOX_CHARGE_EFFICIENCY = 0.90;
const FOX_DEFAULT_MIN_SOC_ON_GRID = 10;
const FOX_SKIP_CHARGING_SOC = 85;
const FOX_BATTERY_DEGRADATION_EUR_KWH = 0.03;
const FOX_MIN_DISCHARGE_SPREAD_EUR = 0.005;
const FOX_WEEKDAY_NO_MIDDAY_MORNING_MULTIPLIER = 1.18;
const FOX_MIDDAY_TOPUP_MORNING_MULTIPLIER = 1.18;
const FOX_MIN_MIDDAY_TOPUP_MORNING_SPREAD_EUR = 0.005;
const FOX_EVENING_ROUND_TRIP_EFFICIENCY = 0.85;
const FOX_MIN_EVENING_PROFIT_EUR = 0.005;
const FOX_WEEKDAY_EVENING_START_HOUR = 17;
const FOX_WEEKEND_EVENING_START_HOUR = 16;
const FOX_EVENING_BENCHMARK_START_HOUR = 17;
const FOX_EVENING_BENCHMARK_END_HOUR = 20;
const FOX_MIDDAY_SPREAD_MULTIPLIER = 1.18;
const FOX_MIN_MIDDAY_SPREAD_EUR = 0.06;
const FOX_MESSAGES = {
  ERROR_MESSAGES: {
    missingTimeZone:
      'SCRIPT_TIME_ZONE is missing from Script Properties. ' +
      'For example, set it to Europe/Amsterdam.',
    invalidTimeZone:
      "SCRIPT_TIME_ZONE '{timeZone}' is not a valid time zone: {details}",
    energyZeroNotPublished:
      'EnergyZero has not yet published all prices for {date}; the Fox ESS schedule was not updated.',
    energyZeroHttp: 'EnergyZero API returned HTTP {status}: {responseText}',
    energyZeroInvalidJson: 'EnergyZero API returned invalid JSON: {responseText}',
    energyZeroInvalidPriceList: 'EnergyZero API did not return a valid price list.',
    energyZeroInvalidTimestampOrPrice: 'EnergyZero contains an invalid timestamp or price.',
    energyZeroIncompletePriceDay:
      'EnergyZero did not return a complete price day for {date}.',
    energyZeroNonContiguousIntervals: 'EnergyZero price intervals are not contiguous.',
    energyChartsHttp: 'Energy-Charts API returned HTTP {status}: {responseText}',
    energyChartsInvalidJson: 'Energy-Charts API returned invalid JSON: {responseText}',
    energyChartsInvalidPrices: 'Energy-Charts API returned invalid price data.',
    energyChartsIncompleteDay:
      'Energy-Charts API did not return a complete price day for {date}.',
    invalidCurrentSoc: 'Fox ESS did not return a valid current SoC value.',
    invalidConsumerPriceProperty:
      '{propertyName} must be a non-negative finite number when configured.',
    requiredChargingTimeExceedsPriceDay:
      'The calculated charging window does not fit within the available price intervals.',
    missingFoxCredentials: 'FOX_API_KEY or FOX_DEVICE_SN is missing in Script Properties.',
    invalidForcePower:
      'FOX_FD_POWER_W must be set in Script Properties to a positive integer number of watts.',
    invalidBatteryCapacity:
      'FOX_BATTERY_CAPACITY_WH must be set in Script Properties to a positive finite number of watt-hours.',
    invalidMinSocOnGrid:
      'FOX_MIN_SOC_ON_GRID must be an integer from 10 to 100 when configured.',
    invalidSchedulerConfiguration:
      'Fox ESS did not return a valid Scheduler V3 configuration.',
    missingSchedulerModes: 'The Fox ESS response did not include the supported scheduler modes.',
    unsupportedSchedulerModes:
      'This Fox ESS device does not support these modes: {modes}.',
    invalidMaximumGroupCount: 'Fox ESS did not return a valid maximum group count.',
    tooManyScheduleGroups:
      'The schedule contains {groupCount} groups, but Fox ESS allows at most ' +
      '{maxGroupCount}. The existing schedule was not updated.',
    foxApiHttp: 'Fox ESS API returned HTTP {status}: {responseText}',
    foxApiInvalidJson:
      'Fox ESS API returned invalid JSON (HTTP {status}): {responseText}',
    foxApiInvalidResponse: 'Fox ESS API returned an invalid response: {responseText}',
    foxApiError: 'Fox ESS API error ({errno}): {responseText}',
    schedulerValueOutOfRange:
      'Fox scheduler value {fieldName}={value} is outside the device range {minimum}-{maximum}.'
  },
  ALERT_EMAIL: {
    testSubject: 'Fox ESS alert test',
    testBody: 'This is a test alert email from your Fox ESS battery schedule script.'
  },
  LOG_messages: {
    triggerSet: 'Fox ESS battery trigger set for approximately {hour}:00 ({timeZone}).',
    middayTriggerSet:
      'Fox ESS midday battery trigger set for approximately {time} ({timeZone}).',
    afternoonTriggerSet:
      'Fox ESS afternoon battery trigger set for approximately {time} ({timeZone}).',
    afternoonPricesUnavailable:
      'Warning: EnergyZero has not yet published all prices for {date}; ' +
      'skipping the Fox ESS afternoon schedule update.',
    afternoonPriceRetryScheduled:
      'EnergyZero and Energy-Charts prices for {date} are unavailable; retrying the Fox ESS afternoon ' +
      'update in approximately {minutes} minutes, for up to three hours.',
    afternoonPriceRetryExpired:
      'EnergyZero and Energy-Charts prices for {date} remained unavailable for three hours; ' +
      'Fox ESS afternoon retries stopped.',
    energyChartsFallbackSuccess:
      'EnergyZero prices unavailable for {date}; fetched fallback prices from Energy-Charts.',
    energyChartsFallbackFailed:
      'EnergyZero prices unavailable for {date}; Energy-Charts fallback failed: {details}',
    alertTestEmailSent: 'Sent test alert email to {email}.',
    alertTestEmailSkipped:
      'Script authorization is complete. No test email was sent because ALERT_EMAIL is unset.',
    scheduleUpdateLocked:
      'Warning: Fox ESS schedule update skipped because another update holds the script lock.',
    requestRetry:
      'Retrying external API request (attempt {attempt} of {maxAttempts}) in ' +
      '{delayMs} ms after {reason}.',
    failureNotificationFailed:
      'Could not send the Fox ESS failure notification email: {details}',
    scheduleUpdated:
      'Fox ESS scheduler updated for {date}: SoC {currentSoc}%, ' +
      '{requiredQuarters} charging quarter(s), ' +
      'effective overnight reference {effectiveReferencePrice} EUR/kWh, ' +
      '{groupCount}/{maxGroupCount} group(s), ' +
      'morning discharge threshold {minDischargePrice} EUR/kWh, ' +
      'after-{eveningStartHour}:00 threshold {eveningDischargePrice} EUR/kWh; ' +
      'midday top-up {middayTopUp}; next-day replacement {replacementInfo}.'
  }
};

/**
 * Run once to install or reinstall the daily Fox ESS battery triggers.
 */
function installFoxBatteryTrigger() {
  const timeZone = getFoxBatteryTimeZone();
  const targetHandlers = [
    'syncFoxESSForTomorrow',
    'syncFoxESSVoorMorgen',
    'syncFoxESSForMidday',
    'syncFoxESSForAfternoon',
    FOX_AFTERNOON_RETRY_HANDLER
  ];

  ScriptApp.getProjectTriggers()
    .filter(trigger => targetHandlers.includes(trigger.getHandlerFunction()))
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));
  clearFoxAfternoonPriceRetry();

  ScriptApp.newTrigger('syncFoxESSForTomorrow')
    .timeBased()
    .everyDays(1)
    .atHour(FOX_SYNC_TRIGGER_HOUR)
    .inTimezone(timeZone)
    .create();

  ScriptApp.newTrigger('syncFoxESSForMidday')
    .timeBased()
    .everyDays(1)
    .atHour(FOX_MIDDAY_TRIGGER_HOUR)
    .nearMinute(15)
    .inTimezone(timeZone)
    .create();

  ScriptApp.newTrigger('syncFoxESSForAfternoon')
    .timeBased()
    .everyDays(1)
    .atHour(FOX_AFTERNOON_TRIGGER_HOUR)
    .nearMinute(0)
    .inTimezone(timeZone)
    .create();

  Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.triggerSet, {
    hour: FOX_SYNC_TRIGGER_HOUR,
    timeZone: timeZone
  }));
  Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.middayTriggerSet, {
    time: `${FOX_MIDDAY_TRIGGER_HOUR}:15`,
    timeZone: timeZone
  }));
  Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.afternoonTriggerSet, {
    time: `${FOX_AFTERNOON_TRIGGER_HOUR}:00`,
    timeZone: timeZone
  }));
}

/**
 * Sends a test alert email to authorize MailApp and verify ALERT_EMAIL delivery.
 * This helper does not read or modify the Fox ESS schedule.
 */
function authorizeAndTestAlert() {
  const alertEmail = PropertiesService.getScriptProperties().getProperty('ALERT_EMAIL');
  if (typeof alertEmail !== 'string' || alertEmail.trim() === '') {
    Logger.log(FOX_MESSAGES.LOG_messages.alertTestEmailSkipped);
    return;
  }

  const recipient = alertEmail.trim();
  MailApp.sendEmail(
    recipient,
    FOX_MESSAGES.ALERT_EMAIL.testSubject,
    FOX_MESSAGES.ALERT_EMAIL.testBody
  );
  Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.alertTestEmailSent, {
    email: recipient
  }));
}

/**
 * Runs at 23:00 to plan tomorrow's battery modes from SoC and market prices.
 */
function syncFoxESSForTomorrow() {
  updateFoxChargeSchedule(false);
}

/**
 * Runs around 10:15 to re-evaluate today's remaining midday charge window.
 */
function syncFoxESSForMidday() {
  updateFoxChargeSchedule(true);
}

/**
 * Runs around 16:00 to re-evaluate tonight using tomorrow's overnight prices.
 */
function syncFoxESSForAfternoon() {
  updateFoxChargeSchedule(false, true);
}

function retryFoxESSAfternoonPrices() {
  const state = getFoxAfternoonPriceRetryState();
  if (!state) {
    return;
  }
  if (Date.now() >= state.deadline) {
    stopFoxAfternoonPriceRetries(state.date);
    return;
  }
  const timeZone = getFoxBatteryTimeZone();
  if (getFoxTomorrowBounds(timeZone).date !== state.date) {
    clearFoxAfternoonPriceRetry();
    return;
  }
  syncFoxESSForAfternoon();
}

function getFoxAfternoonPriceRetryState() {
  const rawState = PropertiesService.getScriptProperties()
    .getProperty(FOX_AFTERNOON_RETRY_STATE_PROPERTY);
  if (rawState === null) {
    return null;
  }
  const state = JSON.parse(rawState);
  if (!state || typeof state.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(state.date) ||
      !Number.isFinite(state.deadline) ||
      (state.triggerId !== null &&
       (typeof state.triggerId !== 'string' || state.triggerId.length === 0))) {
    throw new Error('Fox ESS afternoon price retry state is invalid.');
  }
  return state;
}

function scheduleFoxAfternoonPriceRetry(date) {
  const scriptProperties = PropertiesService.getScriptProperties();
  let state = getFoxAfternoonPriceRetryState();
  if (state && state.date !== date) {
    clearFoxAfternoonPriceRetry();
    state = null;
  }
  if (!state) {
    state = {
      date: date,
      deadline: Date.now() + FOX_PRICE_RETRY_WINDOW_MS,
      triggerId: null
    };
  }

  const now = Date.now();
  if (now >= state.deadline) {
    stopFoxAfternoonPriceRetries(date);
    return;
  }
  if (state.triggerId && ScriptApp.getProjectTriggers()
      .some(trigger => trigger.getUniqueId() === state.triggerId)) {
    return;
  }

  const delayMs = Math.min(FOX_PRICE_RETRY_INTERVAL_MS, state.deadline - now);
  const trigger = ScriptApp.newTrigger(FOX_AFTERNOON_RETRY_HANDLER)
    .timeBased()
    .after(delayMs)
    .create();
  state.triggerId = trigger.getUniqueId();
  scriptProperties.setProperty(
    FOX_AFTERNOON_RETRY_STATE_PROPERTY,
    JSON.stringify(state)
  );
  Logger.log(formatFoxMessage(
    FOX_MESSAGES.LOG_messages.afternoonPriceRetryScheduled,
    { date: date, minutes: Math.ceil(delayMs / 60000) }
  ));
}

function stopFoxAfternoonPriceRetries(date) {
  clearFoxAfternoonPriceRetry();
  Logger.log(formatFoxMessage(
    FOX_MESSAGES.LOG_messages.afternoonPriceRetryExpired,
    { date: date }
  ));
}

function clearFoxAfternoonPriceRetry() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const state = getFoxAfternoonPriceRetryState();
  if (!state) {
    return;
  }
  if (state.triggerId) {
    const trigger = ScriptApp.getProjectTriggers()
      .find(item => item.getUniqueId() === state.triggerId);
    if (trigger) {
      ScriptApp.deleteTrigger(trigger);
    }
  }
  scriptProperties.deleteProperty(FOX_AFTERNOON_RETRY_STATE_PROPERTY);
}

function getFoxBatteryTimeZone() {
  const timeZone = PropertiesService.getScriptProperties().getProperty('SCRIPT_TIME_ZONE');
  if (!timeZone) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.missingTimeZone);
  }

  try {
    Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  } catch (error) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.invalidTimeZone, {
      timeZone: timeZone,
      details: error.message
    }));
  }
  return timeZone;
}

function getFoxDayBounds(timeZone, dayOffset) {
  const today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  const [year, month, day] = today.split('-').map(Number);
  const targetDate = new Date(Date.UTC(year, month - 1, day + dayOffset));
  const dayAfterTarget = new Date(Date.UTC(year, month - 1, day + dayOffset + 1));
  const date = Utilities.formatDate(targetDate, 'UTC', 'yyyy-MM-dd');

  return {
    date: date,
    apiDate: Utilities.formatDate(targetDate, 'UTC', 'dd-MM-yyyy'),
    start: Utilities.parseDate(
      `${date} 00:00:00`,
      timeZone,
      'yyyy-MM-dd HH:mm:ss'
    ),
    end: Utilities.parseDate(
      Utilities.formatDate(dayAfterTarget, 'UTC', 'yyyy-MM-dd') + ' 00:00:00',
      timeZone,
      'yyyy-MM-dd HH:mm:ss'
    )
  };
}

function getFoxTomorrowBounds(timeZone) {
  return getFoxDayBounds(timeZone, 1);
}

function getFoxTodayBounds(timeZone) {
  return getFoxDayBounds(timeZone, 0);
}

function getFoxOptionalCostProperty(scriptProperties, propertyName) {
  const rawValue = scriptProperties.getProperty(propertyName);
  if (rawValue === null) {
    return 0;
  }
  const value = Number(rawValue);
  if (rawValue.trim() === '' || !Number.isFinite(value) || value < 0) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.invalidConsumerPriceProperty,
      { propertyName: propertyName }
    ));
  }
  return value;
}

function applyFoxConsumerPrices(intervals, scriptProperties) {
  const energyTax = getFoxOptionalCostProperty(
    scriptProperties,
    'ENERGY_TAX_EUR_KWH'
  );
  const supplierFee = getFoxOptionalCostProperty(
    scriptProperties,
    'SUPPLIER_FEE_EUR_KWH'
  );
  const vatPercentage = getFoxOptionalCostProperty(
    scriptProperties,
    'VAT_PERCENTAGE'
  );
  const vatMultiplier = 1 + vatPercentage / 100;
  return intervals.map(interval => {
    const price = (interval.price + supplierFee) * vatMultiplier + energyTax;
    if (!Number.isFinite(price)) {
      throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyZeroInvalidTimestampOrPrice);
    }
    return {
      start: interval.start,
      end: interval.end,
      price: price
    };
  });
}

function fetchFoxWithRetry(url, options, maxAttempts = 3, baseDelayMs = 3000) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = UrlFetchApp.fetch(url, options);
    } catch (error) {
      if (attempt >= maxAttempts) {
        throw error;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.requestRetry, {
        attempt: attempt + 1,
        maxAttempts: maxAttempts,
        delayMs: delayMs,
        reason: 'network error'
      }));
      Utilities.sleep(delayMs);
      continue;
    }

    const status = response.getResponseCode();
    if (!FOX_RETRYABLE_HTTP_STATUSES.includes(status) || attempt >= maxAttempts) {
      return response;
    }
    const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
    Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.requestRetry, {
      attempt: attempt + 1,
      maxAttempts: maxAttempts,
      delayMs: delayMs,
      reason: `HTTP ${status}`
    }));
    Utilities.sleep(delayMs);
  }
}

function fetchFoxEnergyZeroPrices(dayBounds) {
  try {
    return fetchFoxEnergyZeroPricesFromEnergyZero(dayBounds);
  } catch (energyZeroError) {
    if (!isIncompleteFoxEnergyZeroError(energyZeroError)) {
      throw energyZeroError;
    }

    try {
      const intervals = fetchFoxEnergyChartsPrices(dayBounds);
      Logger.log(formatFoxMessage(
        FOX_MESSAGES.LOG_messages.energyChartsFallbackSuccess,
        { date: dayBounds.date }
      ));
      return intervals;
    } catch (energyChartsError) {
      Logger.log(formatFoxMessage(
        FOX_MESSAGES.LOG_messages.energyChartsFallbackFailed,
        {
          date: dayBounds.date,
          details: energyChartsError.message || String(energyChartsError)
        }
      ));
      throw new Error(
        formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.energyZeroNotPublished, {
          date: dayBounds.date
        }) +
        ` Energy-Charts fallback also failed: ${energyChartsError.message || String(energyChartsError)}`
      );
    }
  }
}

function fetchFoxEnergyZeroPricesFromEnergyZero(dayBounds) {
  const url =
    `${FOX_PRICE_API_URL}?energyType=ENERGY_TYPE_ELECTRICITY` +
    `&date=${encodeURIComponent(dayBounds.apiDate)}&interval=INTERVAL_QUARTER`;
  const response = fetchFoxWithRetry(url, { muteHttpExceptions: true });
  const status = response.getResponseCode();
  const responseText = response.getContentText();

  if (status !== 200) {
    // EnergyZero returns this 404 until all quarter-hour prices for the requested date are published.
    if (status === 404 &&
        responseText.toLowerCase().includes('prices do not span the whole requested date')) {
      throw new Error(
        formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.energyZeroNotPublished, {
          date: dayBounds.date
        })
      );
    }
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.energyZeroHttp, {
      status: status,
      responseText: responseText
    }));
  }

  let priceData;
  try {
    priceData = JSON.parse(responseText);
  } catch (error) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.energyZeroInvalidJson, {
      responseText: responseText
    }));
  }
  if (!priceData || !Array.isArray(priceData.base)) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyZeroInvalidPriceList);
  }

  const intervals = priceData.base
    .filter(record => {
      if (!record || typeof record.start !== 'string') {
        return false;
      }
      const start = new Date(record.start);
      return !Number.isNaN(start.getTime()) &&
        start >= dayBounds.start && start < dayBounds.end;
    })
    .map(record => {
      const start = new Date(record.start);
      const end = new Date(record.end);
      const rawPrice = record.price && record.price.value;
      const price = Number(rawPrice);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ||
          end.getTime() - start.getTime() !== FOX_PRICE_INTERVAL_MINUTES * 60000 ||
          (typeof rawPrice !== 'string' && typeof rawPrice !== 'number') ||
          rawPrice === '' || !Number.isFinite(price)) {
        throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyZeroInvalidTimestampOrPrice);
      }
      return { start: start, end: end, price: price };
    });

  if (intervals.length === 0 ||
      intervals[0].start.getTime() !== dayBounds.start.getTime() ||
      intervals[intervals.length - 1].end.getTime() !== dayBounds.end.getTime()) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.energyZeroIncompletePriceDay, {
      date: dayBounds.date
    }));
  }

  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i].start.getTime() !== intervals[i - 1].end.getTime()) {
      throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyZeroNonContiguousIntervals);
    }
  }
  return intervals;
}

function isIncompleteFoxEnergyZeroError(error) {
  const message = error && typeof error.message === 'string'
    ? error.message
    : '';
  return message.startsWith(
    FOX_MESSAGES.ERROR_MESSAGES.energyZeroNotPublished.split('{date}')[0]
  ) || message.startsWith(
    FOX_MESSAGES.ERROR_MESSAGES.energyZeroIncompletePriceDay.split('{date}')[0]
  ) || message === FOX_MESSAGES.ERROR_MESSAGES.energyZeroNonContiguousIntervals;
}

function fetchFoxEnergyChartsPrices(dayBounds) {
  const requestUrl =
    `${FOX_ENERGY_CHARTS_PRICE_API_URL}?bzn=${encodeURIComponent(FOX_ENERGY_CHARTS_BIDDING_ZONE)}` +
    `&start=${encodeURIComponent(dayBounds.start.toISOString())}` +
    `&end=${encodeURIComponent(dayBounds.end.toISOString())}`;
  const response = fetchFoxWithRetry(requestUrl, { muteHttpExceptions: true });
  const responseText = response.getContentText();
  if (response.getResponseCode() !== 200) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.energyChartsHttp,
      {
        status: response.getResponseCode(),
        responseText: responseText
      }
    ));
  }

  let priceData;
  try {
    priceData = JSON.parse(responseText);
  } catch (error) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.energyChartsInvalidJson,
      { responseText: responseText }
    ));
  }
  if (!priceData || !Array.isArray(priceData.unix_seconds) ||
      !Array.isArray(priceData.price) ||
      priceData.unix_seconds.length !== priceData.price.length) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
  }

  const startMs = dayBounds.start.getTime();
  const endMs = dayBounds.end.getTime();
  const records = [];
  priceData.unix_seconds.forEach((seconds, index) => {
    if (!Number.isInteger(seconds)) {
      throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    const start = new Date(seconds * 1000);
    if (!Number.isFinite(start.getTime())) {
      throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    if (start.getTime() < startMs || start.getTime() >= endMs) {
      return;
    }
    const rawPrice = priceData.price[index];
    if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice)) {
      throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    records.push({ start: start, price: rawPrice / 1000 });
  });
  records.sort((left, right) => left.start.getTime() - right.start.getTime());

  if (records.length < 2) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }
  const intervalMs = records[1].start.getTime() - records[0].start.getTime();
  const dayDurationMs = endMs - startMs;
  if ((intervalMs !== FOX_PRICE_INTERVAL_MINUTES * 60000 && intervalMs !== 60 * 60000) ||
      !Number.isInteger(dayDurationMs / intervalMs) ||
      records.length !== dayDurationMs / intervalMs ||
      records[0].start.getTime() !== startMs ||
      records[records.length - 1].start.getTime() + intervalMs !== endMs ||
      records.some((record, index) => index > 0 &&
        record.start.getTime() - records[index - 1].start.getTime() !== intervalMs)) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }

  const intervals = [];
  records.forEach(record => {
    const quarterCount = intervalMs / (FOX_PRICE_INTERVAL_MINUTES * 60000);
    for (let quarter = 0; quarter < quarterCount; quarter++) {
      const start = new Date(record.start.getTime() + quarter * FOX_PRICE_INTERVAL_MINUTES * 60000);
      intervals.push({
        start: start,
        end: new Date(start.getTime() + FOX_PRICE_INTERVAL_MINUTES * 60000),
        price: record.price
      });
    }
  });
  if (intervals.length !== dayDurationMs / (FOX_PRICE_INTERVAL_MINUTES * 60000) ||
      intervals[0].start.getTime() !== startMs ||
      intervals[intervals.length - 1].end.getTime() !== endMs ||
      intervals.some((interval, index) => index > 0 &&
        interval.start.getTime() !== intervals[index - 1].end.getTime())) {
    throw new Error(formatFoxMessage(
      FOX_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }
  return intervals;
}

function getFoxBatterySoc(apiKey, deviceSN) {
  const result = foxApiPost(
    '/op/v0/device/real/query',
    apiKey,
    { sn: deviceSN, variables: ['SoC'] }
  );
  const data = Array.isArray(result) && result[0] && result[0].datas;
  const socData = Array.isArray(data) && data.find(item => item.variable === 'SoC');
  const rawSoc = socData && socData.value;
  const soc = Number(rawSoc);
  if ((typeof rawSoc !== 'string' && typeof rawSoc !== 'number') ||
      rawSoc === '' || !Number.isFinite(soc) || soc < 0 || soc > 100) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidCurrentSoc);
  }
  return soc;
}

function getFoxLocalClockIndex(interval, timeZone) {
  const hour = Number(Utilities.formatDate(interval.start, timeZone, 'H'));
  const minute = Number(Utilities.formatDate(interval.start, timeZone, 'm'));
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 ||
      !Number.isInteger(minute) || minute < 0 || minute >= 60 || minute % 15 !== 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.energyZeroInvalidTimestampOrPrice);
  }
  return hour * 4 + minute / 15;
}

function findCheapestPriceWindow(
  intervals,
  quarterCount,
  timeZone,
  startHour,
  endHour,
  startMinute,
  notBefore
) {
  if (!Number.isInteger(quarterCount) || quarterCount < 1 ||
      !Number.isInteger(startHour) || startHour < 0 || startHour > 23 ||
      !Number.isInteger(endHour) || endHour < 1 || endHour > 24 ||
      startHour >= endHour) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.requiredChargingTimeExceedsPriceDay);
  }

  const earliestMinute = startMinute === undefined ? 0 : startMinute;
  if (!Number.isInteger(earliestMinute) || earliestMinute < 0 ||
      earliestMinute >= 60 || earliestMinute % 15 !== 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.requiredChargingTimeExceedsPriceDay);
  }

  let cheapestStart = -1;
  let cheapestAverage = Infinity;
  for (let start = 0; start <= intervals.length - quarterCount; start++) {
    const first = intervals[start];
    const firstClockIndex = first.clockIndex === undefined
      ? getFoxLocalClockIndex(first, timeZone)
      : first.clockIndex;
    const firstHour = Math.floor(firstClockIndex / 4);
    const firstMinute = firstClockIndex % 4 * 15;
    if (firstHour < startHour || firstHour >= endHour ||
        (firstHour === startHour && firstMinute < earliestMinute) ||
        (notBefore && first.start < notBefore)) {
      continue;
    }

    let totalPrice = 0;
    let contiguous = true;
    for (let offset = 0; offset < quarterCount; offset++) {
      const interval = intervals[start + offset];
      const clockIndex = interval.clockIndex === undefined
        ? getFoxLocalClockIndex(interval, timeZone)
        : interval.clockIndex;
      const hour = Math.floor(clockIndex / 4);
      if (clockIndex !== firstClockIndex + offset ||
          hour < startHour || hour >= endHour ||
          (notBefore && interval.start < notBefore)) {
        contiguous = false;
        break;
      }
      totalPrice += interval.price;
    }
    if (!contiguous) {
      continue;
    }

    const averagePrice = totalPrice / quarterCount;
    if (averagePrice < cheapestAverage) {
      cheapestStart = start;
      cheapestAverage = averagePrice;
    }
  }
  if (cheapestStart < 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.requiredChargingTimeExceedsPriceDay);
  }
  return {
    start: cheapestStart,
    averagePrice: cheapestAverage,
    clockIndex: intervals[cheapestStart].clockIndex === undefined
      ? getFoxLocalClockIndex(intervals[cheapestStart], timeZone)
      : intervals[cheapestStart].clockIndex
  };
}

function getFoxAveragePriceInHours(prices, timeZone, startHour, endHour) {
  const matchingPrices = prices.filter(interval => {
    const clockIndex = interval.clockIndex === undefined
      ? getFoxLocalClockIndex(interval, timeZone)
      : interval.clockIndex;
    const hour = Math.floor(clockIndex / 4);
    return hour >= startHour && hour < endHour;
  });
  if (matchingPrices.length === 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.requiredChargingTimeExceedsPriceDay);
  }
  return matchingPrices.reduce((sum, interval) => sum + interval.price, 0) /
    matchingPrices.length;
}

function parseFoxStoredChargePrice(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return null;
  }
  const value = typeof rawValue === 'string'
    ? (rawValue.trim() === '' ? null : Number(rawValue.trim()))
    : rawValue;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function getFoxStoredChargePrice(scriptProperties) {
  return parseFoxStoredChargePrice(
    scriptProperties.getProperty(FOX_STORED_PRICE_PROPERTY)
  );
}

function createFoxBatteryPlan(prices, currentSoc, timeZone, targetDate, options) {
  const planOptions = options || {};
  const middayOnly = planOptions.middayOnly === true;
  const afternoonOnly = planOptions.afternoonOnly === true;
  const storedChargePrice = parseFoxStoredChargePrice(
    planOptions.storedChargePrice === undefined ? null : planOptions.storedChargePrice
  );
  const minSocOnGrid = planOptions.minSocOnGrid === undefined
    ? FOX_DEFAULT_MIN_SOC_ON_GRID
    : planOptions.minSocOnGrid;
  const batteryCapacityWh = planOptions.batteryCapacityWh === undefined
    ? 2400
    : planOptions.batteryCapacityWh;
  const forcePowerWatts = planOptions.forcePowerWatts === undefined
    ? 1200
    : planOptions.forcePowerWatts;
  const chargeEfficiency = planOptions.chargeEfficiency === undefined
    ? FOX_CHARGE_EFFICIENCY
    : planOptions.chargeEfficiency;
  const chargeSocSwing = 100 - minSocOnGrid;
  const fullChargeQuarters = Math.ceil(
    (batteryCapacityWh * (chargeSocSwing / 100)) /
    (forcePowerWatts * chargeEfficiency * (FOX_PRICE_INTERVAL_MINUTES / 60))
  );
  const requiredQuarters = currentSoc >= FOX_SKIP_CHARGING_SOC
    ? 0
    : Math.ceil(
      (batteryCapacityWh * ((100 - currentSoc) / 100)) /
      (forcePowerWatts * chargeEfficiency * (FOX_PRICE_INTERVAL_MINUTES / 60))
    );
  const primaryChargeScheduled =
    !middayOnly && !afternoonOnly && requiredQuarters > 0;
  // When charging is skipped, use a hypothetical overnight window as a reference.
  const referenceQuarters = requiredQuarters || Math.max(fullChargeQuarters, 1);
  const overnightWindow = findCheapestPriceWindow(
    prices,
    referenceQuarters,
    timeZone,
    0,
    7
  );
  const middayQuarterCount = afternoonOnly
    ? 0
    : middayOnly
      ? requiredQuarters
      : Math.max(1, Math.ceil(fullChargeQuarters * 0.6));
  const middayWindow = middayQuarterCount > 0
    ? findCheapestPriceWindow(
      prices,
      middayQuarterCount,
      timeZone,
      10,
      15,
      middayOnly ? 30 : 0,
      planOptions.notBefore
    )
    : null;
  const eveningAveragePrice = getFoxAveragePriceInHours(
    prices,
    timeZone,
    FOX_EVENING_BENCHMARK_START_HOUR,
    FOX_EVENING_BENCHMARK_END_HOUR
  );
  const middayTopUpScheduled = Boolean(middayWindow &&
    eveningAveragePrice >=
      middayWindow.averagePrice * FOX_MIDDAY_SPREAD_MULTIPLIER &&
    eveningAveragePrice - middayWindow.averagePrice >=
      FOX_MIN_MIDDAY_SPREAD_EUR);
  const hasFullMiddayCharge = middayTopUpScheduled;
  const weekday = Number(Utilities.formatDate(targetDate, timeZone, 'u'));
  const isWeekend = weekday === 6 || weekday === 7;
  const eveningStartHour = isWeekend
    ? FOX_WEEKEND_EVENING_START_HOUR
    : FOX_WEEKDAY_EVENING_START_HOUR;
  const effectiveOvernightReference = !primaryChargeScheduled &&
      storedChargePrice !== null
    ? Math.max(overnightWindow.averagePrice, storedChargePrice)
    : overnightWindow.averagePrice;
  const replacementWindow = afternoonOnly && Array.isArray(planOptions.replacementPrices)
    ? findCheapestPriceWindow(
      planOptions.replacementPrices,
      referenceQuarters,
      timeZone,
      0,
      7
    )
    : null;
  const morningEffectiveRef = Math.max(effectiveOvernightReference, 0);
  const morningMultiplier = hasFullMiddayCharge
    ? FOX_MIDDAY_TOPUP_MORNING_MULTIPLIER
    : FOX_WEEKDAY_NO_MIDDAY_MORNING_MULTIPLIER;
  const morningMinimumSpread = hasFullMiddayCharge
    ? FOX_MIN_MIDDAY_TOPUP_MORNING_SPREAD_EUR
    : FOX_MIN_DISCHARGE_SPREAD_EUR;
  // Recover inverter losses, add battery wear, and retain the minimum spread.
  const baseMorningThreshold = Math.max(
    morningEffectiveRef * morningMultiplier,
    morningEffectiveRef + morningMinimumSpread
  ) + FOX_BATTERY_DEGRADATION_EUR_KWH;
  const morningDischargeThreshold = !isWeekend && !hasFullMiddayCharge
    ? Math.max(baseMorningThreshold, eveningAveragePrice * 0.80)
    : baseMorningThreshold;
  const eveningReferencePrice = hasFullMiddayCharge
    ? middayWindow.averagePrice
    : replacementWindow
      ? Math.min(effectiveOvernightReference, replacementWindow.averagePrice)
      : effectiveOvernightReference;
  const effectiveEveningRef = Math.max(eveningReferencePrice, 0);
  // Cover round-trip inverter losses, battery wear, and minimum net profit.
  const baseEveningThreshold =
    effectiveEveningRef / FOX_EVENING_ROUND_TRIP_EFFICIENCY +
    FOX_BATTERY_DEGRADATION_EUR_KWH +
    FOX_MIN_EVENING_PROFIT_EUR;
  const eveningDischargeThreshold = Math.max(
    baseEveningThreshold,
    eveningAveragePrice * 0.85
  );
  const intervals = prices.map(interval => {
    const clockIndex = interval.clockIndex === undefined
      ? getFoxLocalClockIndex(interval, timeZone)
      : interval.clockIndex;
    const hour = Math.floor(clockIndex / 4);
    let workMode;
    if (primaryChargeScheduled &&
        clockIndex >= overnightWindow.clockIndex &&
        clockIndex < overnightWindow.clockIndex + requiredQuarters) {
      workMode = 'ForceCharge';
    } else if (middayTopUpScheduled &&
        clockIndex >= middayWindow.clockIndex &&
        clockIndex < middayWindow.clockIndex + middayQuarterCount) {
      workMode = 'ForceCharge';
    } else if (currentSoc < FOX_SKIP_CHARGING_SOC &&
        interval.price < FOX_NEGATIVE_PRICE_CHARGE_THRESHOLD_EUR &&
        (!planOptions.notBefore || interval.start >= planOptions.notBefore)) {
      workMode = 'ForceCharge';
    } else {
      const dischargeThreshold = hour >= eveningStartHour
        ? eveningDischargeThreshold
        : morningDischargeThreshold;
      workMode = interval.price >= dischargeThreshold ? 'SelfUse' : 'Backup';
    }
    return {
      start: interval.start,
      end: interval.end,
      clockIndex: clockIndex,
      workMode: workMode
    };
  });

  const antiChatterModes = intervals.map(interval => interval.workMode);
  for (let i = 1; i < intervals.length - 1; i++) {
    if (antiChatterModes[i] === 'SelfUse' &&
        antiChatterModes[i - 1] === 'Backup' &&
        antiChatterModes[i + 1] === 'Backup' &&
        intervals[i - 1].clockIndex === intervals[i].clockIndex - 1 &&
        intervals[i + 1].clockIndex === intervals[i].clockIndex + 1) {
      intervals[i].workMode = 'Backup';
    }
  }

  for (let i = 1; i < intervals.length - 1; i++) {
    if (antiChatterModes[i] === 'Backup' &&
        antiChatterModes[i - 1] === 'SelfUse' &&
        antiChatterModes[i + 1] === 'SelfUse' &&
        intervals[i - 1].clockIndex === intervals[i].clockIndex - 1 &&
        intervals[i + 1].clockIndex === intervals[i].clockIndex + 1) {
      intervals[i].workMode = 'SelfUse';
    }
  }

  if ((middayOnly || afternoonOnly) && planOptions.notBefore) {
    const firstActiveInterval = intervals.find(
      interval => interval.end > planOptions.notBefore
    );
    const leadingMode = firstActiveInterval
      ? firstActiveInterval.workMode
      : 'Backup';
    intervals.forEach(interval => {
      if (interval.end <= planOptions.notBefore) {
        interval.workMode = leadingMode;
      }
    });
  }

  return {
    currentSoc: currentSoc,
    requiredQuarters: requiredQuarters,
    averageChargePrice: overnightWindow.averagePrice,
    effectiveReferencePrice: effectiveOvernightReference,
    minDischargePrice: morningDischargeThreshold,
    eveningStartHour: eveningStartHour,
    eveningDischargePrice: eveningDischargeThreshold,
    middayTopUpScheduled: middayTopUpScheduled,
    middayWindow: middayWindow,
    middayWindowEndClockIndex: middayWindow
      ? middayWindow.clockIndex + middayQuarterCount
      : null,
    middayAveragePrice: middayWindow ? middayWindow.averagePrice : null,
    replacementAveragePrice: replacementWindow
      ? replacementWindow.averagePrice
      : null,
    intervals: intervals
  };
}

function calculateFoxUpdatedStoredChargePrice({
  currentSoc,
  storedChargePrice,
  intervals,
  prices,
  batteryCapacityWh,
  forcePowerWatts,
  chargeEfficiency
}) {
  const previousPrice = parseFoxStoredChargePrice(storedChargePrice);
  const pricesByClockIndex = new Map();
  prices.forEach(price => {
    if (price.clockIndex !== undefined) {
      pricesByClockIndex.set(price.clockIndex, price);
    }
  });
  const forceChargePrices = [];
  intervals.forEach((interval, index) => {
    if (interval.workMode !== 'ForceCharge') {
      return;
    }
    const priceEntry = interval.clockIndex !== undefined
      ? pricesByClockIndex.get(interval.clockIndex)
      : null;
    const priceInterval = priceEntry || prices[index];
    forceChargePrices.push(priceInterval.price);
  });
  if (forceChargePrices.length === 0) {
    return null;
  }

  const newChargeAveragePrice = forceChargePrices.reduce(
    (sum, price) => sum + price,
    0
  ) / forceChargePrices.length;
  const energyPerQuarterWh = forcePowerWatts * chargeEfficiency *
    (FOX_PRICE_INTERVAL_MINUTES / 60);
  const rawAddedSoc = (
    forceChargePrices.length * energyPerQuarterWh / batteryCapacityWh
  ) * 100;
  const addedSoc = Math.min(Math.max(0, 100 - currentSoc), rawAddedSoc);
  if (addedSoc <= 0) {
    return null;
  }
  if (previousPrice === null) {
    return newChargeAveragePrice;
  }

  const effectiveCurrentSoc = Math.min(
    Math.max(0, currentSoc),
    100 - addedSoc
  );
  return (
    previousPrice * effectiveCurrentSoc +
    newChargeAveragePrice * addedSoc
  ) / (effectiveCurrentSoc + addedSoc);
}

function validateFoxSchedulerIntervals(intervals, timeZone) {
  const localTimes = new Map();
  intervals.forEach(interval => {
    const localStart = Utilities.formatDate(interval.start, timeZone, 'HH:mm');
    const clockIndex = getFoxLocalClockIndex(interval, timeZone);
    const existing = localTimes.get(localStart);
    if (existing) {
      existing.priceTotal += interval.price;
      existing.count += 1;
    } else {
      localTimes.set(localStart, {
        start: interval.start,
        end: interval.end,
        clockIndex: clockIndex,
        priceTotal: interval.price,
        count: 1
      });
    }
  });
  return Array.from(localTimes.values())
    .sort((left, right) => left.clockIndex - right.clockIndex)
    .map(interval => ({
      start: interval.start,
      end: interval.end,
      clockIndex: interval.clockIndex,
      price: interval.priceTotal / interval.count
    }));
}

function mergeFoxScheduleGroups(intervals, scheduleValues, timeZone) {
  const merged = [];
  intervals.forEach(interval => {
    const clockIndex = interval.clockIndex === undefined
      ? getFoxLocalClockIndex(interval, timeZone)
      : interval.clockIndex;
    const previous = merged[merged.length - 1];
    if (previous && previous.workMode === interval.workMode &&
        previous.endClockIndex === clockIndex) {
      previous.endClockIndex = clockIndex + 1;
    } else {
      merged.push({
        startClockIndex: clockIndex,
        endClockIndex: clockIndex + 1,
        workMode: interval.workMode
      });
    }
  });

  return merged.map(group => {
    const startHour = Math.floor(group.startClockIndex / 4);
    const startMinute = group.startClockIndex % 4 * 15;
    let endHour = Math.floor(group.endClockIndex / 4);
    let endMinute = group.endClockIndex % 4 * 15;
    if (group.endClockIndex === 96) {
      // Fox ESS schedule groups use 23:59 as the inclusive end-of-day endpoint.
      endHour = 23;
      endMinute = 59;
    }

    return {
      workMode: group.workMode,
      startHour: startHour,
      startMinute: startMinute,
      endHour: endHour,
      endMinute: endMinute,
      extraParam: scheduleValues
    };
  });
}

function updateFoxChargeSchedule(middayOnly, afternoonOnly) {
  let lock;
  let lockAcquired = false;
  try {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) {
      Logger.log(FOX_MESSAGES.LOG_messages.scheduleUpdateLocked);
      if (afternoonOnly) {
        const retryState = getFoxAfternoonPriceRetryState();
        if (retryState) {
          scheduleFoxAfternoonPriceRetry(retryState.date);
        }
      }
      return;
    }
    lockAcquired = true;
    updateFoxChargeScheduleLocked(middayOnly, afternoonOnly === true);
  } catch (error) {
    if (afternoonOnly) {
      clearFoxAfternoonPriceRetry();
    }
    try {
      sendFoxScheduleFailureEmail(middayOnly, afternoonOnly === true, error);
    } catch (notificationError) {
      Logger.log(formatFoxMessage(
        FOX_MESSAGES.LOG_messages.failureNotificationFailed,
        { details: notificationError.message || String(notificationError) }
      ));
    }
    throw error;
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

function sendFoxScheduleFailureEmail(middayOnly, afternoonOnly, error) {
  const alertEmail = PropertiesService.getScriptProperties().getProperty('ALERT_EMAIL');
  if (typeof alertEmail !== 'string' || alertEmail.trim() === '') {
    return;
  }

  const mode = afternoonOnly ? 'afternoon' : middayOnly ? 'midday' : 'tomorrow';
  let targetDate = 'unavailable';
  try {
    const timeZone = getFoxBatteryTimeZone();
    const targetDay = middayOnly || afternoonOnly
      ? getFoxTodayBounds(timeZone)
      : getFoxTomorrowBounds(timeZone);
    targetDate = targetDay.date;
  } catch (dateError) {
    targetDate = `unavailable (${dateError.message || String(dateError)})`;
  }

  const errorMessage = error && error.message ? error.message : String(error);
  const subject = `Fox ESS ${mode} schedule update failed`;
  const body = [
    `Run mode: ${mode}`,
    `Target date: ${targetDate}`,
    `Error: ${errorMessage}`
  ].join('\n');
  try {
    MailApp.sendEmail(alertEmail.trim(), subject, body);
  } catch (mailError) {
    Logger.log(formatFoxMessage(
      FOX_MESSAGES.LOG_messages.failureNotificationFailed,
      { details: mailError.message || String(mailError) }
    ));
  }
}

function updateFoxChargeScheduleLocked(middayOnly, afternoonOnly) {
  const timeZone = getFoxBatteryTimeZone();
  const scriptProperties = PropertiesService.getScriptProperties();
  const apiKey = scriptProperties.getProperty('FOX_API_KEY');
  const deviceSN = scriptProperties.getProperty('FOX_DEVICE_SN');
  const forcePowerWatts = Number(scriptProperties.getProperty('FOX_FD_POWER_W'));
  const batteryCapacityWh = Number(scriptProperties.getProperty('FOX_BATTERY_CAPACITY_WH'));
  const rawMinSocOnGrid = scriptProperties.getProperty('FOX_MIN_SOC_ON_GRID');
  const minSocOnGrid = rawMinSocOnGrid === null
    ? FOX_DEFAULT_MIN_SOC_ON_GRID
    : Number(rawMinSocOnGrid);

  if (!apiKey || !deviceSN) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.missingFoxCredentials);
  }
  if (!Number.isInteger(forcePowerWatts) || forcePowerWatts <= 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidForcePower);
  }
  if (!Number.isFinite(batteryCapacityWh) || batteryCapacityWh <= 0) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidBatteryCapacity);
  }
  if (rawMinSocOnGrid !== null &&
      (!Number.isFinite(minSocOnGrid) || !Number.isInteger(minSocOnGrid) ||
       minSocOnGrid < 10 || minSocOnGrid > 100)) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidMinSocOnGrid);
  }

  const scheduleValues = {
    minSocOnGrid: minSocOnGrid,
    fdSoc: 100,
    fdPwr: forcePowerWatts,
    maxSoc: 100
  };

  const targetDay = middayOnly || afternoonOnly
    ? getFoxTodayBounds(timeZone)
    : getFoxTomorrowBounds(timeZone);
  const rawPrices = fetchFoxEnergyZeroPrices(targetDay);
  const consumerPrices = applyFoxConsumerPrices(rawPrices, scriptProperties);
  const prices = validateFoxSchedulerIntervals(consumerPrices, timeZone);
  let replacementPrices;
  if (afternoonOnly) {
    const tomorrowDay = getFoxTomorrowBounds(timeZone);
    try {
      const rawTomorrowPrices = fetchFoxEnergyZeroPrices(tomorrowDay);
      replacementPrices = validateFoxSchedulerIntervals(
        applyFoxConsumerPrices(rawTomorrowPrices, scriptProperties),
        timeZone
      );
    } catch (error) {
      const unpublishedPrefix =
        FOX_MESSAGES.ERROR_MESSAGES.energyZeroNotPublished.split('{date}')[0];
      if (error && typeof error.message === 'string' &&
          error.message.startsWith(unpublishedPrefix)) {
        scheduleFoxAfternoonPriceRetry(tomorrowDay.date);
        Logger.log(formatFoxMessage(
          FOX_MESSAGES.LOG_messages.afternoonPricesUnavailable,
          { date: tomorrowDay.date }
        ));
        return;
      }
      clearFoxAfternoonPriceRetry();
      throw error;
    }
    clearFoxAfternoonPriceRetry();
  }
  const currentSoc = getFoxBatterySoc(apiKey, deviceSN);
  let storedChargePrice;
  if (currentSoc <= minSocOnGrid + 5) {
    scriptProperties.deleteProperty(FOX_STORED_PRICE_PROPERTY);
    storedChargePrice = null;
  } else {
    storedChargePrice = getFoxStoredChargePrice(scriptProperties);
  }
  const plan = createFoxBatteryPlan(
    prices,
    currentSoc,
    timeZone,
    targetDay.start,
    {
      middayOnly: middayOnly,
      afternoonOnly: afternoonOnly,
      notBefore: middayOnly || afternoonOnly ? new Date() : undefined,
      replacementPrices: replacementPrices,
      minSocOnGrid: minSocOnGrid,
      batteryCapacityWh: batteryCapacityWh,
      forcePowerWatts: forcePowerWatts,
      chargeEfficiency: FOX_CHARGE_EFFICIENCY,
      storedChargePrice: storedChargePrice
    }
  );
  const groups = mergeFoxScheduleGroups(plan.intervals, scheduleValues, timeZone);

  const scheduler = foxApiPost(
    '/op/v3/device/scheduler/get',
    apiKey,
    { deviceSN: deviceSN }
  );
  if (!scheduler || typeof scheduler !== 'object') {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidSchedulerConfiguration);
  }

  const properties = scheduler.properties || {};
  const workModeProperty = getFoxSchedulerProperty(properties, 'workmode');
  const supportedModes = workModeProperty && workModeProperty.enumList;
  if (!Array.isArray(supportedModes)) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.missingSchedulerModes);
  }
  const requiredModes = [...new Set(groups.map(group => group.workMode))];
  const unsupportedModes = requiredModes.filter(mode => !supportedModes.includes(mode));
  if (unsupportedModes.length > 0) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.unsupportedSchedulerModes, {
      modes: unsupportedModes.join(', ')
    }));
  }

  const maxGroupCount = Number(scheduler.maxGroupCount);
  if (!Number.isInteger(maxGroupCount) || maxGroupCount < 1) {
    throw new Error(FOX_MESSAGES.ERROR_MESSAGES.invalidMaximumGroupCount);
  }
  if (groups.length > maxGroupCount) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.tooManyScheduleGroups, {
      groupCount: groups.length,
      maxGroupCount: maxGroupCount
    }));
  }

  Object.keys(scheduleValues).forEach(fieldName => {
    validateFoxSchedulerValue(properties, fieldName, scheduleValues[fieldName]);
  });

  foxApiPost(
    '/op/v3/device/scheduler/enable',
    apiKey,
    {
      deviceSN: deviceSN,
      isDefault: false,
      groups: groups
    }
  );

  const updatedStoredPrice = calculateFoxUpdatedStoredChargePrice({
    currentSoc: currentSoc,
    storedChargePrice: storedChargePrice,
    intervals: plan.intervals,
    prices: prices,
    batteryCapacityWh: batteryCapacityWh,
    forcePowerWatts: forcePowerWatts,
    chargeEfficiency: FOX_CHARGE_EFFICIENCY
  });
  if (updatedStoredPrice !== null && Number.isFinite(updatedStoredPrice)) {
    scriptProperties.setProperty(
      FOX_STORED_PRICE_PROPERTY,
      updatedStoredPrice.toFixed(5)
    );
  }

  Logger.log(formatFoxMessage(FOX_MESSAGES.LOG_messages.scheduleUpdated, {
    date: targetDay.date,
    currentSoc: currentSoc,
    requiredQuarters: plan.requiredQuarters,
    effectiveReferencePrice: plan.effectiveReferencePrice.toFixed(4),
    groupCount: groups.length,
    maxGroupCount: maxGroupCount,
    minDischargePrice: plan.minDischargePrice.toFixed(4),
    eveningStartHour: plan.eveningStartHour,
    eveningDischargePrice: plan.eveningDischargePrice.toFixed(4),
    middayTopUp: plan.middayWindow
      ? (plan.middayTopUpScheduled ? 'scheduled ' : 'not scheduled; candidate ') +
        formatFoxClockIndex(plan.middayWindow.clockIndex) +
        '-' +
        formatFoxClockIndex(plan.middayWindowEndClockIndex) +
        ' at ' + plan.middayAveragePrice.toFixed(4) + ' EUR/kWh'
      : 'not scheduled',
    replacementInfo: plan.replacementAveragePrice !== null
      ? plan.replacementAveragePrice.toFixed(4) + ' EUR/kWh'
      : 'not applicable'
  }));
}

function formatFoxClockIndex(clockIndex) {
  const hour = Math.floor(clockIndex / 4);
  const minute = clockIndex % 4 * 15;
  return ('0' + hour).slice(-2) + ':' + ('0' + minute).slice(-2);
}

function foxApiPost(path, apiKey, payload) {
  const response = fetchFoxWithRetry(FOX_BASE_URL + path, {
    method: 'post',
    contentType: 'application/json',
    headers: createFoxRequestHeaders(path, apiKey),
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  const responseText = response.getContentText();
  if (status < 200 || status >= 300) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.foxApiHttp, {
      status: status,
      responseText: responseText || '(empty response)'
    }));
  }

  let envelope;
  try {
    envelope = JSON.parse(responseText);
  } catch (error) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.foxApiInvalidJson, {
      status: status,
      responseText: responseText || '(empty response)'
    }));
  }
  if (!envelope || typeof envelope !== 'object') {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.foxApiInvalidResponse, {
      responseText: responseText
    }));
  }
  if (envelope.errno !== 0) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.foxApiError, {
      errno: envelope.errno,
      responseText: responseText
    }));
  }

  return envelope.result;
}

function getFoxSchedulerProperty(properties, name) {
  const key = Object.keys(properties).find(
    propertyName => propertyName.toLowerCase() === name.toLowerCase()
  );
  return key ? properties[key] : null;
}

function validateFoxSchedulerValue(properties, fieldName, value) {
  const property = getFoxSchedulerProperty(properties, fieldName);
  const range = property && property.range;
  if (!range) {
    return;
  }

  const minimum = Number(range.min);
  const maximum = Number(range.max);
  if ((Number.isFinite(minimum) && value < minimum) ||
      (Number.isFinite(maximum) && value > maximum)) {
    throw new Error(formatFoxMessage(FOX_MESSAGES.ERROR_MESSAGES.schedulerValueOutOfRange, {
      fieldName: fieldName,
      value: value,
      minimum: range.min,
      maximum: range.max
    }));
  }
}

function formatFoxMessage(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => values[key]);
}

function createFoxRequestHeaders(path, apiKey) {
  const timestamp = Date.now().toString();
  const rawSignature = `${path}\r\n${apiKey}\r\n${timestamp}`;
  const signatureBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    rawSignature,
    Utilities.Charset.UTF_8
  );
  const signature = signatureBytes
    .map(byte => ('0' + (byte & 0xff).toString(16)).slice(-2))
    .join('');

  return {
    token: apiKey,
    timestamp: timestamp,
    signature: signature,
    lang: 'en'
  };
}
