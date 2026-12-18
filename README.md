# Cheap Energy Calendar

This Google Apps Script project contains two independent schedules:

- `CheapEnergyCalendar.gs` creates calendar events for the five cheapest
  electricity hours tomorrow.
- `FoxBatteryManager.gs` plans and uploads tomorrow's Fox ESS battery schedule
  from live battery charge and day-ahead prices.

Both use EnergyZero first and fall back to the Fraunhofer ISE Energy-Charts API
only when EnergyZero reports unpublished or incomplete day-ahead prices. The
battery manager does not read or depend on calendar events.

Both scripts use the `base` price stream from the
[EnergyZero public API](https://public.api.energyzero.nl/public/v1/prices).
It is the market price in EUR/kWh excluding VAT, not a complete supplier bill.

## Background & Real-world results

This project started with a simple goal: automatically adding the cheapest electricity hours to our shared family calendar (`CheapEnergyCalendar.gs`) so everyone at home could easily see when to run the dishwasher or washing machine.

Using a Fox ESS home battery, I initially relied on my energy supplier's built-in smart control. When that integration broke down and customer support remained unresponsive, I expanded the project with `FoxBatteryManager.gs`—an independent, transparent arbitrage script running on Google Apps Script using quarter-hour EPEX/EnergyZero prices.

![Fox ESS Battery Performance](images/foxess-performance.png)

* **Nov 7 – Nov 15, 2026:** Supplier-managed smart control (inconsistent charging/discharging cycles).
* **Nov 16 – Nov 18, 2026:** Supplier integration disconnected; battery sat idle.
* **Nov 20, 2026 onwards:** Controlled by `FoxBatteryManager.gs` — consistent daily cycles, taking advantage of both overnight lows and midday top-ups for evening peaks.

## Calendar script

`scheduleCheapestElectricity` validates the API response for exactly four
15-minute prices per hour in tomorrow's Dutch local day, averages those prices,
and selects the five cheapest hours.

Existing `Goedkope stroom` events for tomorrow are case-insensitively matched
and replaced. Adjacent selected hours become one event. Events are pale green;
an event containing a negative hourly average is blue.

The calendar update runs at approximately 16:00 in the configured
`SCRIPT_TIME_ZONE`. This allows for EnergyZero publication around 14:00 UTC in
both winter and summer. The script queries EnergyZero first. If it reports the
unpublished-date response, or returns an incomplete quarter-hour day, the
script tries the Energy-Charts API for the Dutch bidding zone. That fallback
must cover the entire local day with contiguous intervals; hourly values are
expanded to four identical quarter-hours, and EUR/MWh values are converted to
EUR/kWh. Calendar events use the source note `Bron: Energy-Charts API
(fallback, marktprijs, exclusief btw).` when fallback prices are used.

Malformed prices, network errors, and other EnergyZero HTTP errors retain the
existing error behavior. If both sources lack a complete day, events remain
untouched and the script retries approximately every 10 minutes for up to
three hours using one-time Apps Script triggers. Retry logs include the target
date and next delay in minutes; the final log says both sources remained
unavailable for three hours.

## Battery script

`syncFoxESSForTomorrow` fetches tomorrow's quarter-hour prices and the current
SoC from the Fox ESS API. `syncFoxESSForAfternoon` fetches today's and
tomorrow's prices to update tonight's remaining schedule using tomorrow's
cheapest overnight charge window as a replacement-cost reference.

The manager:

- calculates required charging quarters from the configured battery capacity
  and force-charge power, using 90% charging efficiency and 15-minute intervals.
  For this setup, 2110 Wh at 1200 W rounds up to eight quarters for a
  10%-to-100% charge;
- schedules the primary charge in the cheapest contiguous window from 00:00 to
  07:00;
- uses a hypothetical cheapest full-charge-length overnight window as the
  discharge reference when SoC is at least 85%, even though it skips the
  primary charge;
- estimates the 23:00 plan's midday top-up as 60% of the full-charge quarter
  count, rounded up with a minimum of one quarter; the 10:15 re-evaluation uses
  the remaining required charging quarters instead. Either top-up is scheduled
  only when the average price from 17:00 to 20:00 is at least 1.18 times the
  candidate window's average price and the absolute spread is at least
  0.06 EUR/kWh;
- sets **ForceCharge** for each scheduled charging window;
- also sets **ForceCharge** for any remaining interval whose all-in consumer
  price is below `FOX_NEGATIVE_PRICE_CHARGE_THRESHOLD_EUR` (default `0`
  EUR/kWh). This charges automatically at negative all-in prices, including
  outside the overnight and midday windows, but only when SoC is below 85%
  (`FOX_SKIP_CHARGING_SOC`); the 10:15 re-evaluation does not schedule past
  intervals;
- uses all-in consumer prices, adding the optional supplier fee and VAT to the
  wholesale price and energy tax. Before the evening start, both morning
  multipliers are 1.18 to cover round-trip inverter losses. The morning
  threshold is the higher of 1.18 times the non-negative overnight reference
  or that reference plus 0.005 EUR/kWh, then adds the 0.03 EUR/kWh battery
  degradation cost;
- applies these thresholds to non-charging intervals:

  | Time | Condition | Threshold |
  | --- | --- | --- |
  | Before the evening start (17:00 weekdays, 16:00 weekends) | Midday top-up scheduled | Higher of 1.18 times the non-negative overnight reference or that reference plus 0.005 EUR/kWh, then add 0.03 EUR/kWh battery degradation |
  | Before 17:00 on weekdays | No midday top-up scheduled, including when SoC is at least 85% during the 10:15 re-evaluation | Higher of the morning threshold using the overnight reference and 1.18 multiplier, or 80% of the 17:00 to 20:00 average price |
  | Before 16:00 on weekends | No midday top-up scheduled | Higher of 1.18 times the non-negative overnight reference or that reference plus 0.005 EUR/kWh, then add 0.03 EUR/kWh battery degradation |
  | From the evening start (17:00 weekdays, 16:00 weekends) | Midday top-up scheduled | Higher of the non-negative midday reference price divided by 0.85, plus 0.03 EUR/kWh battery degradation and 0.005 EUR/kWh minimum net profit, or 85% of the 17:00 to 20:00 average price |
  | From the evening start (17:00 weekdays, 16:00 weekends) | No midday top-up scheduled, including when SoC is at least 85% during the 10:15 re-evaluation | Higher of the non-negative overnight reference price divided by 0.85, plus 0.03 EUR/kWh battery degradation and 0.005 EUR/kWh minimum net profit, or 85% of the 17:00 to 20:00 average price |
  | From the evening start during the 16:00 afternoon run | No midday top-up; tomorrow's overnight prices are available | Use the lower of the effective overnight reference and tomorrow's cheapest 00:00-07:00 charging-window average, then account for 0.85 round-trip efficiency, 0.03 EUR/kWh degradation, and 0.005 EUR/kWh minimum net profit; retain the 85% evening-average floor |

  At or above the applicable threshold, the mode is **SelfUse**; below it,
  the mode is **Backup**. Scheduled charging intervals remain **ForceCharge**.
  When a primary overnight charge is scheduled, its current overnight-window
  average is the reference. If no primary overnight charge is scheduled, the
  automatically stored charge price can raise the overnight-based morning
  reference. A scheduled midday top-up supplies the evening reference instead;
  it does not replace the overnight-based morning reference.
- tracks `LAST_CHARGE_AVG_PRICE_EUR` automatically in Script Properties as a
  SoC-weighted average across scheduled charging intervals, including charge
  windows on successive days. This stored cost floor helps prevent discharging
  at a loss after market prices drop. It is updated only after Fox ESS accepts
  a schedule, and resets automatically when current SoC is at or below
  `minSocOnGrid + 5` percentage points. Do not add this managed property to
  Script Properties manually.
- smooths isolated single-quarter mode changes: **SelfUse** between
  **Backup** intervals becomes **Backup**, and **Backup** between contiguous
  **SelfUse** intervals becomes **SelfUse**. This smoothing does not change
  **ForceCharge** intervals;
- merges adjacent intervals with identical modes;
- rejects the plan if the merged group count exceeds Fox ESS's reported
  `maxGroupCount`, and does not replace the existing schedule.

`maxGroupCount` is queried from the inverter on each update through
`/op/v3/device/scheduler/get`. Newer Scheduler V3 devices such as the
MQ2200-M-AC support up to 95 schedule groups, allowing quarter-hour granularity,
while older Fox ESS inverters may be limited to 8 or 10 groups. Run
`test-foxess-scheduler-get.ps1` to check the value reported by your specific
inverter.

After a successful update, the schedule log includes a `next-day replacement`
value. The 16:00 run reports tomorrow's cheapest overnight charging-window
average to four decimal places in EUR/kWh; other runs report `not applicable`.

The estimated 60%-of-full-charge top-up in the 23:00 plan is evaluated
independently of the 85% primary-charge skip. The 10:15 re-evaluation instead
uses live SoC and may calculate zero required quarters. At or above 85%, it
does not schedule a midday top-up; the stricter no-top-up discharge thresholds
still apply, and the log reports the top-up as not scheduled.
An additional trigger runs around 10:15, reads live SoC, and re-evaluates
today's cheapest qualifying charge window from 10:30 to 15:00. It updates the
schedule for the rest of the day. The 16:00 afternoon trigger updates tonight's
remaining schedule without scheduling a midday top-up. It uses tomorrow's
cheapest overnight charging window as a replacement-cost reference, allowing
discharge during tonight's peak when an overnight refill is economical.
EnergyZero is queried first; only its unpublished-day response or an incomplete
day triggers the Energy-Charts fallback. Fallback prices are validated for the
whole local day and normalized to contiguous 15-minute EUR/kWh intervals
before consumer costs and planner validation are applied. Other EnergyZero
network or HTTP errors retain the existing retry and notification behavior.
If both sources fail for tomorrow, the afternoon trigger leaves the schedule
unchanged, sends no failure alert, and retries every approximately 10 minutes
for up to three hours. If prices remain unavailable, retries stop; the 23:00
trigger will plan tomorrow later. Retry logs include the target date and next
delay in minutes, and the final log reports both sources unavailable for three
hours. Successful fallback use is logged. The afternoon trigger shares the
calendar's 16:00 run time so tomorrow's prices are more likely to be published
before the replacement-cost calculation. Elapsed intervals before either
daytime trigger are collapsed into one leading mode matching the first active
interval, conserving `maxGroupCount` schedule groups. Price windows use local
clock times; on the autumn clock change, repeated quarter-hour prices are
averaged by local time before planning so the schedule contains no duplicate
clock slots.

`SelfUse` relies on the existing HomeWizard P1 zero-export setup. The battery
manager does not communicate with the P1 meter.

### Daily Decision Flow

```mermaid
flowchart TD
    A["23:00 daily plan"] --> B{"SoC >= 85%?"}
    B -- Yes --> C["Skip primary overnight charge<br/>Use hypothetical overnight window"]
    B -- No --> D["Plan required overnight charge<br/>in cheapest 00:00-07:00 window"]
    C --> E["Estimate midday top-up at 60% of full-charge quarters"]
    D --> E
    E --> F{"Both midday price checks pass?"}
    F -- Yes --> G[Schedule estimated midday ForceCharge quarters]
    F -- No --> H[Do not schedule midday top-up]

    I["10:15 re-evaluation reads live SoC"] --> J{"Charge quarters remain<br/>and SoC is below 85%?"}
    J -- Yes --> K["Evaluate required-length window<br/>from 10:30-15:00"]
    K --> L{"Both midday price checks pass?"}
    L -- Yes --> M[Schedule remaining ForceCharge quarters]
    L -- No --> N[Do not schedule midday top-up]
    J -- No --> O[Do not schedule midday top-up]

    AA["16:00 afternoon update"] --> AB{"EnergyZero prices complete?"}
    AB -- Yes --> AD["Use lower of effective overnight price<br/>and tomorrow's cheapest overnight window"]
    AB -- No --> fallback["Fetch Energy-Charts fallback"]
    fallback --> fallbackComplete{"Complete local day?"}
    fallbackComplete -- Yes --> AD
    fallbackComplete -- No --> retryCheck{"Three-hour retry window remains?"}
    retryCheck -- Yes --> retryWait["Leave schedule unchanged.<br/>Retry after about 10 minutes."]
    retryWait --> AB
    retryCheck -- No --> retryEnd["Leave schedule unchanged.<br/>Stop retries."]

    A --> P{"SoC at or below minSocOnGrid + 5?"}
    I --> P
    AD --> P
    P -- Yes --> Q[Delete stored charge price<br/>Treat as unset]
    P -- No --> R[Read valid stored charge price<br/>if present]
    Q --> S{Primary overnight charge scheduled?}
    R --> S
    S -- Yes --> T["Overnight reference = current overnight-window average"]
    S -- No --> U["Overnight reference = higher of current average<br/>and valid stored price, if present"]
    T --> V["Morning uses overnight reference.<br/>Evening uses midday average when topped up;<br/>16:00 uses the lower overnight replacement cost."]
    U --> V
    V --> W{"Price meets applicable threshold?"}
    AD --> W
    W -- Yes --> X[SelfUse]
    W -- No --> Y[Backup]
    X --> Z[Apply 15-minute anti-chatter filter]
    Y --> Z

    G --> AE[Merge charge windows and interval modes]
    H --> AE
    M --> AE
    N --> AE
    O --> AE
    Z --> AE
    AE --> AF{Scheduler enable succeeds?}
    AF -- No --> AG[Do not update stored charge price]
    AF -- Yes --> AH{Any ForceCharge intervals?}
    AH -- Yes --> AI[Persist SoC-weighted charge price<br/>to five decimal places]
    AH -- No --> AJ[Do not overwrite stored charge price]
```

## Setup

1. Create a project at [Google Apps Script](https://script.google.com/).
2. Copy `CheapEnergyCalendar.gs` and `FoxBatteryManager.gs` into the project.
3. Add the following Script Properties under **Project Settings > Script
   Properties**:

   | Property | Required for | Purpose |
   | --- | --- | --- |
   | `SCRIPT_TIME_ZONE` | Both scripts | Local time zone; use `Europe/Amsterdam` for Dutch time. |
   | `CALENDAR_NAME` | Calendar script | Exact calendar name, for example `Huis`. |
   | `FOX_API_KEY` | Battery manager | Fox ESS API key. |
   | `FOX_DEVICE_SN` | Battery manager | Fox ESS inverter serial number. |
   | `FOX_BATTERY_CAPACITY_WH` | Battery manager | Connected battery's rated capacity in watt-hours; use `2110` for the 2.11 kWh battery in this setup. |
   | `FOX_FD_POWER_W` | Battery manager | Supported schedule power in watts, for example `1200` for the MQ2200-M-AC setup. |
   | `FOX_MIN_SOC_ON_GRID` | Battery manager (optional) | Inverter's minimum grid SoC reserve, integer from `10` to `100`; defaults to `10`. |
   | `ALERT_EMAIL` | Battery manager (optional) | Email address for schedule-update failure notifications. |
   | `ENERGY_TAX_EUR_KWH` | Battery manager (optional) | Energy tax including VAT in EUR/kWh, default `0`. |
   | `SUPPLIER_FEE_EUR_KWH` | Battery manager (optional) | Supplier purchase fee excluding VAT in EUR/kWh, default `0`. |
   | `VAT_PERCENTAGE` | Battery manager (optional) | VAT percentage, for example `21`; default `0`. |

   `LAST_CHARGE_AVG_PRICE_EUR` is managed automatically by the battery script;
   do not configure it manually.
   `CALENDAR_PRICE_RETRY_STATE` and `FOX_AFTERNOON_PRICE_RETRY_STATE` are
   script-managed retry state; do not configure them manually. Each is stored
   as JSON with a target date (`yyyy-MM-dd`), retry deadline (finite epoch
   milliseconds), and pending trigger ID (a non-empty string or `null`).
   Installers clear their script's retry state and pending retry trigger.
   `FOX_BATTERY_CAPACITY_WH` is the connected battery's capacity, not the
   inverter's power rating; `FOX_FD_POWER_W` is the charging power. Configure
   both for the actual battery and supported charge power.
   `FOX_MIN_SOC_ON_GRID` sets the inverter's minimum grid-connected SoC reserve.
   It does not change `requiredQuarters` during active charging, which are
   calculated directly from current SoC to 100%; when charging is skipped at
   or above 85%, it scales the hypothetical full-charge reference window.
   When `ALERT_EMAIL` is non-empty, a failed schedule update sends an email with
   its run mode, target date, and error; a mail-sending failure does not replace
   the original error.

4. Set `CALENDAR_NAME` in Script Properties to the exact calendar name. There
   must be exactly one calendar with that name.
5. Save the project and authorize it. The scripts require Google Calendar
   access, external API access, Script Property access, and (if `ALERT_EMAIL` is
   configured) permission to send failure notification email.

`ALERT_EMAIL` can be any recipient address; messages are sent from your Google
account. To authorize the **Send email as you** permission and verify alert
delivery without changing the Fox ESS schedule, run `authorizeAndTestAlert`
manually in the Apps Script editor. If `ALERT_EMAIL` is unset, the helper logs
that authorization is complete and skips sending. Re-running
`installFoxBatteryTrigger` may also prompt for the new permission, but it does
not send a test email.

## Install and run

Run the installer functions once per schedule:

| Function | Action | Default time |
| --- | --- | --- |
| `installCalendarTrigger` | Installs or replaces only the calendar trigger | Approximately 16:00 |
| `installFoxBatteryTrigger` | Installs or replaces all battery triggers | Approximately 10:15, 16:00, and 23:00 |

For a manual calendar run, execute `scheduleCheapestElectricity`. For a manual
battery run, execute `syncFoxESSForTomorrow` to plan tomorrow,
`syncFoxESSForMidday` to re-evaluate today's remaining midday window, or
`syncFoxESSForAfternoon` to update tonight using tomorrow's replacement cost.
Manual runs may update the target calendar or Fox ESS schedule immediately.

The two triggers are independent and should be installed separately. Re-run the
matching installer after changing a trigger hour in the script. Re-run both
installers after changing `SCRIPT_TIME_ZONE`, because both triggers must be
recreated in the new zone.

Google Apps Script time-based triggers run approximately at the configured hour,
not necessarily at an exact minute.

## Script configuration

Calendar constants, event text, the 16:00 trigger hour, the 10-minute retry
interval, three-hour retry window, Energy-Charts NL fallback, and five-hour
selection are at the top of `CheapEnergyCalendar.gs`.

Battery constants, including the 10:15, 16:00, and 23:00 trigger times,
10-minute retry interval, three-hour afternoon retry window, Energy-Charts NL
fallback, 15-minute interval,
`FOX_STORED_PRICE_PROPERTY` (`LAST_CHARGE_AVG_PRICE_EUR`, managed automatically;
not a manually configured Script Property),
`FOX_NEGATIVE_PRICE_CHARGE_THRESHOLD_EUR` (default `0` EUR/kWh), 90% charge
efficiency, 85% SoC skip threshold, 1.18 morning multipliers and
0.005 EUR/kWh morning spreads, 0.03 EUR/kWh battery degradation cost, the
0.85 evening round-trip efficiency assumption and 0.005 EUR/kWh minimum net
evening profit, and the 80% weekday morning evening-price
floor when no midday top-up is scheduled,
17:00 weekday and 16:00 weekend evening starts,
17:00 to 20:00 evening benchmark (`FOX_EVENING_BENCHMARK_START_HOUR` and
`FOX_EVENING_BENCHMARK_END_HOUR`), 60% full-charge quarter estimate and
one-quarter minimum midday top-up, and
1.18 midday spread multiplier and 0.06 EUR/kWh minimum midday spread, are at
the top of `FoxBatteryManager.gs`. Put
supplier-specific taxes, fees, and VAT in the optional Script Properties rather
than source control.

The calendar title and description templates are in `EVENT_TEXT`. If localized,
preserve the `{hours}`, `{minPrice}`, `{maxPrice}`, and `{average}` placeholders.

## Battery plan tests

Run `node --test test-calendar-price-retry.js test-fox-battery-plan.js` with
Node.js 18 or later for offline retry and battery-planning checks. The tests use
Node's built-in test runner, so no npm packages or install step are needed. On
Windows, install Node.js LTS with
`winget install --id OpenJS.NodeJS.LTS --exact`. These tests use simulated
data and do not contact Fox ESS.

## Fox ESS API tests

Run `test-foxess-scheduler-get.ps1` for a read-only Scheduler V3 capability
check, including the inverter-reported `maxGroupCount`.

`test-foxess-scheduler-replace-restore.ps1` captures the current groups,
replaces them with one temporary `ForceCharge(BAT)` group, and restores the
captured groups. It prompts for a safe device-local time window and requires
typing `REPLACE`.

The test window can cause charging. If the restore request fails or the script
is interrupted, restore the saved plan manually in Fox ESS Cloud.
