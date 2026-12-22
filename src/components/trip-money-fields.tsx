"use client";

import { useEffect, useState } from "react";
import { MONEY_LABEL, type MoneyField, readAmount, readRate, toAud, TRIP_CURRENCIES } from "@/lib/money-rules";

export interface MoneyStart {
  amount?: string;
  currency?: string;
  rate?: string;
  rateSource?: string;
  rateDate?: string;
}

const aud = (n: number) => `AUD ${n.toLocaleString("en-AU", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/**
 * One amount: the number, its currency and, for another currency, the exchange rate, with the AUD
 * value beside it. The bank's rate for `day` is filled in until someone types their own.
 */
function MoneyLine({ field, day, start, signed, required, hint, suggestCurrency }: { field: MoneyField; day?: string; start?: MoneyStart; signed: boolean; required: boolean; hint: string; suggestCurrency?: string }) {
  const [amount, setAmount] = useState(start?.amount ?? "");
  const [currency, setCurrency] = useState(start?.currency ?? "AUD");
  const [rate, setRate] = useState(start?.rate ?? "");
  const [source, setSource] = useState(start?.rateSource ?? "");
  const [rateDate, setRateDate] = useState(start?.rateDate ?? "");
  const [looking, setLooking] = useState(false);
  const [noRate, setNoRate] = useState(false);

  // A supplier chosen before anything is typed brings its own currency.
  const [suggested, setSuggested] = useState(suggestCurrency);
  if (suggestCurrency !== suggested) {
    setSuggested(suggestCurrency);
    if (suggestCurrency && !amount.trim() && TRIP_CURRENCIES.includes(suggestCurrency)) {
      setCurrency(suggestCurrency);
      setSource("");
      setRate("");
    }
  }

  // Fill in the bank's rate when the currency or the day changes, unless a rate was typed.
  useEffect(() => {
    if (currency === "AUD" || !day || source === "typed") return;
    let stop = false;
    const go = async () => {
      setLooking(true);
      try {
        const res = await fetch(`/api/fx?currency=${currency}&date=${day}`);
        const json = (await res.json()) as { rate: number | null; date?: string };
        if (stop) return;
        if (json.rate) {
          setRate(String(json.rate));
          setSource("ecb");
          setRateDate(json.date ?? "");
          setNoRate(false);
        } else {
          setNoRate(true);
        }
      } catch {
        if (!stop) setNoRate(true);
      } finally {
        if (!stop) setLooking(false);
      }
    };
    void go();
    return () => {
      stop = true;
    };
  }, [currency, day, source]);

  const n = readAmount(amount);
  const r = currency === "AUD" ? 1 : readRate(rate);
  const inAud = n !== undefined && !Number.isNaN(n) && r !== undefined && !Number.isNaN(r) ? toAud(n, currency, r) : undefined;

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted">
        {MONEY_LABEL[field]}
        {required ? "" : " (optional)"}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="field w-36"
          name={`${field}Amount`}
          inputMode="decimal"
          maxLength={16}
          required={required}
          placeholder={signed ? "e.g. 500 or -200" : "e.g. 8,400"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-label={MONEY_LABEL[field]}
        />
        <select
          className="field w-24"
          name={`${field}Currency`}
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value);
            setSource("");
            setRate("");
          }}
          aria-label={`${MONEY_LABEL[field]}: currency`}
        >
          {TRIP_CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {currency !== "AUD" && (
          <label className="flex items-center gap-1 text-xs text-muted">
            1 AUD =
            <input
              className="field w-24"
              name={`${field}Rate`}
              inputMode="decimal"
              maxLength={14}
              value={rate}
              onChange={(e) => {
                setRate(e.target.value);
                setSource("typed");
              }}
              aria-label={`${MONEY_LABEL[field]}: how many ${currency} make 1 AUD`}
            />
            {currency}
          </label>
        )}
        <input type="hidden" name={`${field}RateSource`} value={source} />
        <input type="hidden" name={`${field}RateDate`} value={rateDate} />
        {inAud !== undefined && <span className="text-sm font-semibold text-navy">{currency === "AUD" ? "" : `= ${aud(inAud)}`}</span>}
      </div>
      <span className="text-xs text-muted">
        {currency !== "AUD" && looking && "Finding the exchange rate… "}
        {currency !== "AUD" && !looking && source === "ecb" && rateDate && `Rate from the European Central Bank for ${rateDate}. Type over it to use your own. `}
        {currency !== "AUD" && !looking && noRate && source !== "typed" && `No bank rate for ${currency}: type how many ${currency} make 1 AUD. `}
        {hint}
      </span>
    </div>
  );
}

/** The trip's revenue, supplier cost and commission. `day` is the day the trip ended (for the rates). */
export function TripMoneyFields({ day, start, costCurrency }: { day?: string; start?: Partial<Record<MoneyField, MoneyStart>>; costCurrency?: string }) {
  return (
    <div className="flex flex-col gap-4">
      <MoneyLine field="revenue" day={day} start={start?.revenue} signed={false} required hint="What the customer paid in all. Put 0 if you don't know." />
      <MoneyLine
        field="cost"
        day={day}
        start={start?.cost ?? (costCurrency ? { currency: costCurrency } : undefined)}
        suggestCurrency={costCurrency}
        signed={false}
        required
        hint="What Journeys Unlimited paid the supplier for this trip. Put 0 if nothing was paid."
      />
      <MoneyLine field="commission" day={day} start={start?.commission} signed required hint="Earned on the trip. Use a minus sign for commission paid out, like -200. Put 0 if there was none." />
    </div>
  );
}
