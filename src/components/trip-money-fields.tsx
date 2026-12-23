"use client";

import { useEffect, useState } from "react";
import { type MoneyField, moneyLabel, PAID_TO_LABEL, readAmount, readRate, toAud, TRIP_CURRENCIES } from "@/lib/money-rules";
import type { PaidTo } from "@/lib/types";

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
function MoneyLine({ field, label, day, start, signed, required, hint, suggestCurrency }: { field: MoneyField; label: string; day?: string; start?: MoneyStart; signed: boolean; required: boolean; hint: string; suggestCurrency?: string }) {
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
        {label}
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
          aria-label={label}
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
          aria-label={`${label}: currency`}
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
              aria-label={`${label}: how many ${currency} make 1 AUD`}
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

/**
 * Who the customer paid, then the trip's amounts. Paid to Journeys Unlimited: revenue, supplier
 * cost and commission. Paid to the supplier directly: what the customer paid the supplier (which
 * is also the supplier cost) and the commission the supplier paid back. `day` is the day the trip
 * ended (for the rates).
 */
export function TripMoneyFields({ day, start, costCurrency, paidTo: startPaidTo }: { day?: string; start?: Partial<Record<MoneyField, MoneyStart>>; costCurrency?: string; paidTo?: PaidTo }) {
  const [paidTo, setPaidTo] = useState<PaidTo>(startPaidTo ?? "ju");
  const direct = paidTo === "supplier";
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs text-muted">Who did the customer pay?</legend>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {(["ju", "supplier"] as PaidTo[]).map((p) => (
            <label key={p} className="flex items-center gap-2">
              <input type="radio" name="paidTo" value={p} checked={paidTo === p} onChange={() => setPaidTo(p)} />
              {PAID_TO_LABEL[p]}
            </label>
          ))}
        </div>
      </fieldset>
      <MoneyLine
        field="revenue"
        label={moneyLabel("revenue", paidTo)}
        day={day}
        start={start?.revenue ?? (direct && costCurrency ? { currency: costCurrency } : undefined)}
        suggestCurrency={direct ? costCurrency : undefined}
        signed={false}
        required
        hint={direct ? "The whole trip, in the currency the customer paid the supplier. It counts as what went to the supplier too, so it isn't typed twice. Put 0 if you don't know." : "What the customer paid in all. Put 0 if you don't know."}
      />
      {!direct && (
        <MoneyLine
          field="cost"
          label={moneyLabel("cost")}
          day={day}
          start={start?.cost ?? (costCurrency ? { currency: costCurrency } : undefined)}
          suggestCurrency={costCurrency}
          signed={false}
          required
          hint="What Journeys Unlimited paid the supplier for this trip. Put 0 if nothing was paid."
        />
      )}
      <MoneyLine
        field="commission"
        label={moneyLabel("commission", paidTo)}
        day={day}
        start={start?.commission}
        signed
        required
        hint={direct ? "What the supplier paid Journeys Unlimited for this trip. Put 0 if there was none." : "Earned on the trip. Use a minus sign for commission paid out, like -200. Put 0 if there was none."}
      />
    </div>
  );
}
