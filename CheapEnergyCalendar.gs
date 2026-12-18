const CHEAP_PRICE_COLOR = CalendarApp.EventColor.PALE_GREEN;
const NEGATIVE_PRICE_COLOR = CalendarApp.EventColor.BLUE;
const PRICE_API_URL = 'https://public.api.energyzero.nl/public/v1/prices';
const ENERGY_CHARTS_PRICE_API_URL = 'https://api.energy-charts.info/price';
const ENERGY_CHARTS_BIDDING_ZONE = 'NL';
const PRICE_INTERVAL_MINUTES = 15;
const PRICE_RETRY_INTERVAL_MS = 10 * 60 * 1000;
const PRICE_RETRY_WINDOW_MS = 3 * 60 * 60 * 1000;
const PRICE_RETRY_STATE_PROPERTY = 'CALENDAR_PRICE_RETRY_STATE';
const PRICE_RETRY_HANDLER = 'retryCalendarPrices';
const EVENT_TEXT = {
  title: 'Goedkope stroom',
  summary: 'Een van de {hours} goedkoopste uren van morgen.',
  intervalPrice: 'Prijs in dit interval: \u20AC{minPrice}-\u20AC{maxPrice} per kWh.',
  negativePriceWarning: 'Let op: de gemiddelde uurprijs is negatief.',
  dailyAverage: 'Daggemiddelde: \u20AC{average} per kWh.',
  source: 'Bron: EnergyZero API (marktprijs, exclusief btw).',
  fallbackSource: 'Bron: Energy-Charts API (fallback, marktprijs, exclusief btw).'
};
const CALENDAR_MESSAGES = {
  ERROR_MESSAGES: {
    energyZeroNotPublished:
      'EnergyZero has not yet published prices for {date}. ' +
      'The calendar was not updated; please try again after {hour}:00 ({timeZone}).',
    energyZeroHttp: 'EnergyZero API returned HTTP {status}: {responseText}',
    energyZeroInvalidJson: 'EnergyZero API returned invalid JSON: {responseText}',
    energyZeroInvalidPriceList: 'EnergyZero API did not return a valid price list.',
    energyZeroInvalidTimeOrPrice:
      'EnergyZero API contains an invalid time or price; calendar not updated.',
    energyZeroIncompletePriceDay:
      'EnergyZero API did not return a complete price day; calendar not updated.',
    energyZeroNonContiguousIntervals:
      'EnergyZero API price intervals are not contiguous; calendar not updated.',
    energyChartsHttp: 'Energy-Charts API returned HTTP {status}: {responseText}',
    energyChartsInvalidJson: 'Energy-Charts API returned invalid JSON: {responseText}',
    energyChartsInvalidPrices: 'Energy-Charts API returned invalid price data.',
    energyChartsIncompleteDay:
      'Energy-Charts API did not return a complete price day for {date}.',
    incompleteHourPrices:
      'The price data does not contain four quarter-hour prices for every hour; ' +
      'the calendar was not updated.',
    missingCalendarName:
      'CALENDAR_NAME is missing from Script Properties. Set it to the exact calendar name.',
    calendarNotFound: "Calendar '{calendarName}' not found.",
    multipleCalendarsFound:
      "Multiple calendars found with the name '{calendarName}'; please make the name unique.",
    missingTimeZone:
      'SCRIPT_TIME_ZONE is missing from Script Properties. ' +
      'For example, set it to Europe/Amsterdam.',
    invalidTimeZone:
      "SCRIPT_TIME_ZONE '{timeZone}' is not a valid time zone: {details}"
  },
  LOG_messages: {
    calendarTriggerSet:
      'Calendar trigger set for approximately {hour}:00 ({timeZone}).',
    pricesUnavailableRetryScheduled:
      'EnergyZero and Energy-Charts prices for {date} are unavailable; retrying in approximately ' +
      '{minutes} minutes, for up to three hours.',
    pricesUnavailableRetryExpired:
      'EnergyZero and Energy-Charts prices for {date} remained unavailable for three hours; retries stopped.',
    energyChartsFallbackSuccess:
      'EnergyZero prices unavailable for {date}; fetched fallback prices from Energy-Charts.',
    energyChartsFallbackFailed:
      'EnergyZero prices unavailable for {date}; Energy-Charts fallback failed: {details}',
    calendarUpdated:
      "Calendar '{calendarName}' updated for {date}. {selectedHours} cheapest hours scheduled."
  }
};

const AGENDA_TRIGGER_HOUR = 16;
const CHEAPEST_HOURS = 5;

/**
 * Run once to install or reinstall the daily calendar trigger.
 */
function installCalendarTrigger() {
  const timeZone = getCalendarTimeZone();
  const targetHandlers = [
    'scheduleCheapestElectricity',
    'planGoedkopeStroom',
    PRICE_RETRY_HANDLER
  ];

  ScriptApp.getProjectTriggers()
    .filter(trigger => targetHandlers.includes(trigger.getHandlerFunction()))
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));
  clearCalendarPriceRetry();

  ScriptApp.newTrigger('scheduleCheapestElectricity')
    .timeBased()
    .everyDays(1)
    .atHour(AGENDA_TRIGGER_HOUR)
    .inTimezone(timeZone)
    .create();

  Logger.log(formatTextTemplate(CALENDAR_MESSAGES.LOG_messages.calendarTriggerSet, {
    hour: AGENDA_TRIGGER_HOUR,
    timeZone: timeZone
  }));
}

function retryCalendarPrices() {
  const state = getCalendarPriceRetryState();
  if (!state) {
    return;
  }
  if (Date.now() >= state.deadline) {
    stopCalendarPriceRetries(state.date);
    return;
  }
  const timeZone = getCalendarTimeZone();
  const today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  const [year, month, day] = today.split('-').map(Number);
  const tomorrowDate = Utilities.formatDate(
    new Date(Date.UTC(year, month - 1, day + 1)),
    'UTC',
    'yyyy-MM-dd'
  );
  if (state.date !== tomorrowDate) {
    clearCalendarPriceRetry();
    return;
  }
  scheduleCheapestElectricity();
}

/**
 * Runs at 16:00 to fetch tomorrow's prices and schedule the cheapest hours.
 */
function scheduleCheapestElectricity() {
  const timeZone = getCalendarTimeZone();
  const todayInAmsterdam = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  const [year, month, day] = todayInAmsterdam.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  const dayAfterTomorrow = new Date(Date.UTC(year, month - 1, day + 2));
  const tomorrowDate = Utilities.formatDate(tomorrow, 'UTC', 'yyyy-MM-dd');
  const tomorrowApiDate = Utilities.formatDate(tomorrow, 'UTC', 'dd-MM-yyyy');
  const requestedDayStart = Utilities.parseDate(
    `${tomorrowDate} 00:00:00`,
    timeZone,
    'yyyy-MM-dd HH:mm:ss'
  );
  const dayAfterTomorrowDate = Utilities.formatDate(dayAfterTomorrow, 'UTC', 'yyyy-MM-dd');
  const requestedDayEnd = Utilities.parseDate(
    `${dayAfterTomorrowDate} 00:00:00`,
    timeZone,
    'yyyy-MM-dd HH:mm:ss'
  );
  const requestUrl =
    `${PRICE_API_URL}?energyType=ENERGY_TYPE_ELECTRICITY` +
    `&date=${encodeURIComponent(tomorrowApiDate)}&interval=INTERVAL_QUARTER`;
  let response;
  try {
    response = UrlFetchApp.fetch(requestUrl, { muteHttpExceptions: true });
  } catch (error) {
    clearCalendarPriceRetry();
    throw error;
  }
  const status = response.getResponseCode();
  const responseText = response.getContentText();
  const energyZeroUnpublished = status === 404 &&
    responseText.toLowerCase().includes('prices do not span the whole requested date');
  if (status !== 200 && !energyZeroUnpublished) {
    clearCalendarPriceRetry();
    throw new Error(formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.energyZeroHttp, {
      status: status,
      responseText: responseText
    }));
  }

  let quarterHours = null;
  let sourceNote = EVENT_TEXT.source;
  if (!energyZeroUnpublished) {
    let priceData;
    try {
      priceData = JSON.parse(responseText);
    } catch (error) {
      clearCalendarPriceRetry();
      throw new Error(formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.energyZeroInvalidJson, {
        responseText: responseText
      }));
    }

    if (!priceData || !Array.isArray(priceData.base)) {
      clearCalendarPriceRetry();
      throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyZeroInvalidPriceList);
    }

    try {
      quarterHours = priceData.base
        .filter(record => {
          const start = new Date(record.start);
          return !Number.isNaN(start.getTime()) &&
            start >= requestedDayStart && start < requestedDayEnd;
        })
        .map(record => {
          const start = new Date(record.start);
          const end = new Date(record.end);
          const rawPrice = record.price && record.price.value;
          const price = Number(rawPrice);
          if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ||
              end.getTime() - start.getTime() !== PRICE_INTERVAL_MINUTES * 60000 ||
              (typeof rawPrice !== 'string' && typeof rawPrice !== 'number') ||
              rawPrice === '' || !Number.isFinite(price)) {
            throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyZeroInvalidTimeOrPrice);
          }
          return { start: start, end: end, price: price };
        });
    } catch (error) {
      clearCalendarPriceRetry();
      throw error;
    }

    if (!isCompleteCalendarPriceDay(quarterHours, requestedDayStart, requestedDayEnd)) {
      quarterHours = null;
    }
  }

  if (quarterHours === null) {
    try {
      quarterHours = fetchCalendarEnergyChartsPrices({
        date: tomorrowDate,
        start: requestedDayStart,
        end: requestedDayEnd
      });
      sourceNote = EVENT_TEXT.fallbackSource;
      clearCalendarPriceRetry();
      Logger.log(formatTextTemplate(
        CALENDAR_MESSAGES.LOG_messages.energyChartsFallbackSuccess,
        { date: tomorrowDate }
      ));
    } catch (error) {
      Logger.log(formatTextTemplate(
        CALENDAR_MESSAGES.LOG_messages.energyChartsFallbackFailed,
        { date: tomorrowDate, details: error.message || String(error) }
      ));
      scheduleCalendarPriceRetry(tomorrowDate);
      return;
    }
  } else {
    clearCalendarPriceRetry();
  }

  if (!isCompleteCalendarPriceDay(quarterHours, requestedDayStart, requestedDayEnd)) {
    throw new Error(formatTextTemplate(
      CALENDAR_MESSAGES.ERROR_MESSAGES.energyZeroIncompletePriceDay,
      { date: tomorrowDate }
    ));
  }

  const hourlyPrices = [];
  quarterHours.forEach(item => {
    const hourKey = Math.floor(item.start.getTime() / (60 * 60 * 1000));
    let hour = hourlyPrices[hourlyPrices.length - 1];
    if (!hour || hour.key !== hourKey) {
      hour = { key: hourKey, start: item.start, end: item.end, prices: [] };
      hourlyPrices.push(hour);
    }
    hour.prices.push(item.price);
    hour.end = item.end;
  });

  if (hourlyPrices.some(hour => hour.prices.length !== 4)) {
    throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.incompleteHourPrices);
  }

  const intervals = hourlyPrices.map(hour => {
    const price = hour.prices.reduce((sum, value) => sum + value, 0) / hour.prices.length;
    return {
      start: hour.start,
      end: hour.end,
      price: price,
      hasNegativePrice: price < 0
    };
  });

  const average = intervals.reduce((sum, item) => sum + item.price, 0) / intervals.length;
  const selectedHours = intervals
    .slice()
    .sort((a, b) => a.price - b.price || a.start.getTime() - b.start.getTime())
    .slice(0, Math.min(CHEAPEST_HOURS, intervals.length));
  const selectedHourTimes = new Set(selectedHours.map(item => item.start.getTime()));

  const calendarName = getCalendarName();
  const calendar = getUniqueCalendar(calendarName);
  const dayStart = intervals[0].start;
  const dayEnd = intervals[intervals.length - 1].end;

  calendar.getEvents(dayStart, dayEnd).forEach(event => {
    if (event.getTitle().toLowerCase() === EVENT_TEXT.title.toLowerCase()) {
      event.deleteEvent();
    }
  });

  const createEvent = (start, end, minPrice, maxPrice, hasNegativePrice) => {
    const textValues = {
      hours: selectedHours.length,
      minPrice: minPrice.toFixed(4),
      maxPrice: maxPrice.toFixed(4),
      average: average.toFixed(4)
    };
    const description = [
      formatTextTemplate(EVENT_TEXT.summary, textValues),
      formatTextTemplate(EVENT_TEXT.intervalPrice, textValues),
      ...(hasNegativePrice ? [EVENT_TEXT.negativePriceWarning] : []),
      formatTextTemplate(EVENT_TEXT.dailyAverage, textValues),
      sourceNote
    ].join('\n');

    calendar.createEvent(EVENT_TEXT.title, start, end, {
      description: description
    }).setColor(hasNegativePrice ? NEGATIVE_PRICE_COLOR : CHEAP_PRICE_COLOR);
  };

  let eventStart = null;
  let eventEnd = null;
  let eventMinPrice = null;
  let eventMaxPrice = null;
  let eventHasNegativePrice = false;

  selectedHours.sort((a, b) => a.start.getTime() - b.start.getTime());
  intervals.forEach(item => {
    if (selectedHourTimes.has(item.start.getTime())) {
      if (eventEnd && eventEnd.getTime() !== item.start.getTime()) {
        createEvent(eventStart, eventEnd, eventMinPrice, eventMaxPrice, eventHasNegativePrice);
        eventStart = null;
      }
      if (!eventStart) {
        eventStart = item.start;
        eventMinPrice = item.price;
        eventMaxPrice = item.price;
        eventHasNegativePrice = item.hasNegativePrice;
      } else {
        eventMinPrice = Math.min(eventMinPrice, item.price);
        eventMaxPrice = Math.max(eventMaxPrice, item.price);
        eventHasNegativePrice = eventHasNegativePrice || item.hasNegativePrice;
      }
      eventEnd = item.end;
    } else if (eventStart) {
      createEvent(eventStart, eventEnd, eventMinPrice, eventMaxPrice, eventHasNegativePrice);
      eventStart = null;
      eventEnd = null;
      eventMinPrice = null;
      eventMaxPrice = null;
      eventHasNegativePrice = false;
    }
  });

  if (eventStart) {
    createEvent(eventStart, eventEnd, eventMinPrice, eventMaxPrice, eventHasNegativePrice);
  }

  Logger.log(formatTextTemplate(CALENDAR_MESSAGES.LOG_messages.calendarUpdated, {
    calendarName: calendarName,
    date: tomorrowDate,
    selectedHours: selectedHours.length
  }));
}

function fetchCalendarEnergyChartsPrices(dayBounds) {
  const requestUrl =
    `${ENERGY_CHARTS_PRICE_API_URL}?bzn=${encodeURIComponent(ENERGY_CHARTS_BIDDING_ZONE)}` +
    `&start=${encodeURIComponent(dayBounds.start.toISOString())}` +
    `&end=${encodeURIComponent(dayBounds.end.toISOString())}`;
  const response = UrlFetchApp.fetch(requestUrl, { muteHttpExceptions: true });
  const responseText = response.getContentText();
  if (response.getResponseCode() !== 200) {
    throw new Error(formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsHttp, {
      status: response.getResponseCode(),
      responseText: responseText
    }));
  }

  let priceData;
  try {
    priceData = JSON.parse(responseText);
  } catch (error) {
    throw new Error(formatTextTemplate(
      CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsInvalidJson,
      { responseText: responseText }
    ));
  }
  if (!priceData || !Array.isArray(priceData.unix_seconds) ||
      !Array.isArray(priceData.price) ||
      priceData.unix_seconds.length !== priceData.price.length) {
    throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
  }

  const startMs = dayBounds.start.getTime();
  const endMs = dayBounds.end.getTime();
  const records = [];
  priceData.unix_seconds.forEach((seconds, index) => {
    if (!Number.isInteger(seconds)) {
      throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    const start = new Date(seconds * 1000);
    if (!Number.isFinite(start.getTime())) {
      throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    if (start.getTime() < startMs || start.getTime() >= endMs) {
      return;
    }
    const rawPrice = priceData.price[index];
    if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice)) {
      throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsInvalidPrices);
    }
    records.push({ start: start, price: rawPrice / 1000 });
  });
  records.sort((left, right) => left.start.getTime() - right.start.getTime());

  if (records.length < 2) {
    throw new Error(formatTextTemplate(
      CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }
  const intervalMs = records[1].start.getTime() - records[0].start.getTime();
  const dayDurationMs = endMs - startMs;
  if ((intervalMs !== PRICE_INTERVAL_MINUTES * 60000 && intervalMs !== 60 * 60000) ||
      !Number.isInteger(dayDurationMs / intervalMs) ||
      records.length !== dayDurationMs / intervalMs ||
      records[0].start.getTime() !== startMs ||
      records[records.length - 1].start.getTime() + intervalMs !== endMs ||
      records.some((record, index) => index > 0 &&
        record.start.getTime() - records[index - 1].start.getTime() !== intervalMs)) {
    throw new Error(formatTextTemplate(
      CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }

  const intervals = [];
  records.forEach(record => {
    const quarterCount = intervalMs / (PRICE_INTERVAL_MINUTES * 60000);
    for (let quarter = 0; quarter < quarterCount; quarter++) {
      const start = new Date(record.start.getTime() + quarter * PRICE_INTERVAL_MINUTES * 60000);
      intervals.push({
        start: start,
        end: new Date(start.getTime() + PRICE_INTERVAL_MINUTES * 60000),
        price: record.price
      });
    }
  });
  if (!isCompleteCalendarPriceDay(intervals, dayBounds.start, dayBounds.end)) {
    throw new Error(formatTextTemplate(
      CALENDAR_MESSAGES.ERROR_MESSAGES.energyChartsIncompleteDay,
      { date: dayBounds.date }
    ));
  }
  return intervals;
}

function isCompleteCalendarPriceDay(intervals, dayStart, dayEnd) {
  const expectedCount = (dayEnd.getTime() - dayStart.getTime()) /
    (PRICE_INTERVAL_MINUTES * 60000);
  return Number.isInteger(expectedCount) &&
    intervals.length === expectedCount &&
    intervals.length > 0 &&
    intervals[0].start.getTime() === dayStart.getTime() &&
    intervals[intervals.length - 1].end.getTime() === dayEnd.getTime() &&
    intervals.every((interval, index) =>
      Number.isFinite(interval.price) &&
      interval.end.getTime() - interval.start.getTime() === PRICE_INTERVAL_MINUTES * 60000 &&
      (index === 0 || interval.start.getTime() === intervals[index - 1].end.getTime())
    );
}

function getCalendarPriceRetryState() {
  const rawState = PropertiesService.getScriptProperties()
    .getProperty(PRICE_RETRY_STATE_PROPERTY);
  if (rawState === null) {
    return null;
  }
  const state = JSON.parse(rawState);
  if (!state || typeof state.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(state.date) ||
      !Number.isFinite(state.deadline) ||
      (state.triggerId !== null &&
       (typeof state.triggerId !== 'string' || state.triggerId.length === 0))) {
    throw new Error('Calendar price retry state is invalid.');
  }
  return state;
}

function scheduleCalendarPriceRetry(date) {
  const scriptProperties = PropertiesService.getScriptProperties();
  let state = getCalendarPriceRetryState();
  if (state && state.date !== date) {
    clearCalendarPriceRetry();
    state = null;
  }
  if (!state) {
    state = {
      date: date,
      deadline: Date.now() + PRICE_RETRY_WINDOW_MS,
      triggerId: null
    };
  }

  const now = Date.now();
  if (now >= state.deadline) {
    stopCalendarPriceRetries(date);
    return;
  }
  if (state.triggerId && ScriptApp.getProjectTriggers()
      .some(trigger => trigger.getUniqueId() === state.triggerId)) {
    return;
  }

  const delayMs = Math.min(PRICE_RETRY_INTERVAL_MS, state.deadline - now);
  const trigger = ScriptApp.newTrigger(PRICE_RETRY_HANDLER)
    .timeBased()
    .after(delayMs)
    .create();
  state.triggerId = trigger.getUniqueId();
  scriptProperties.setProperty(PRICE_RETRY_STATE_PROPERTY, JSON.stringify(state));
  Logger.log(formatTextTemplate(
    CALENDAR_MESSAGES.LOG_messages.pricesUnavailableRetryScheduled,
    { date: date, minutes: Math.ceil(delayMs / 60000) }
  ));
}

function stopCalendarPriceRetries(date) {
  clearCalendarPriceRetry();
  Logger.log(formatTextTemplate(
    CALENDAR_MESSAGES.LOG_messages.pricesUnavailableRetryExpired,
    { date: date }
  ));
}

function clearCalendarPriceRetry() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const state = getCalendarPriceRetryState();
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
  scriptProperties.deleteProperty(PRICE_RETRY_STATE_PROPERTY);
}

function formatTextTemplate(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => values[key]);
}

function getCalendarName() {
  const calendarName = PropertiesService.getScriptProperties().getProperty('CALENDAR_NAME');
  if (!calendarName || !calendarName.trim()) {
    throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.missingCalendarName);
  }
  return calendarName;
}

function getUniqueCalendar(calendarName) {
  const calendars = CalendarApp.getCalendarsByName(calendarName);
  if (calendars.length !== 1) {
    throw new Error(
      calendars.length === 0
        ? formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.calendarNotFound, {
            calendarName: calendarName
          })
        : formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.multipleCalendarsFound, {
            calendarName: calendarName
          })
    );
  }
  return calendars[0];
}

function getCalendarTimeZone() {
  const timeZone = PropertiesService.getScriptProperties().getProperty('SCRIPT_TIME_ZONE');
  if (!timeZone) {
    throw new Error(CALENDAR_MESSAGES.ERROR_MESSAGES.missingTimeZone);
  }

  try {
    Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  } catch (error) {
    throw new Error(formatTextTemplate(CALENDAR_MESSAGES.ERROR_MESSAGES.invalidTimeZone, {
      timeZone: timeZone,
      details: error.message
    }));
  }
  return timeZone;
}
