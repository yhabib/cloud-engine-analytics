import { useEffect, useId, useState } from "preact/hooks";
import { Dialog } from "../components/Dialog.tsx";
import { checkRange } from "../lib/custom-range.ts";
import { dayOfIso, isoOfDay, MAX_CUSTOM_DAYS } from "../lib/shared.ts";

// The custom range: two dates of the site, checked by checkRange.
export function RangeDialog(props: {
  open: boolean;
  title?: string;
  onClose: () => void;
  // The days of the range on screen: the dates the form starts with.
  from: number | null;
  to: number | null;
  onApply: (from: number, to: number) => void;
  today: number;
  zoneName: string;
}) {
  const { open, onClose, from, to, onApply, today, zoneName, title = "Custom range" } = props;
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <RangeForm from={from} to={to} today={today} zoneName={zoneName} onClose={onClose} onApply={onApply} />
    </Dialog>
  );
}

function RangeForm(props: {
  from: number | null;
  to: number | null;
  onClose: () => void;
  onApply: (from: number, to: number) => void;
  today: number;
  zoneName: string;
}) {
  const { today } = props;
  const min = isoOfDay(today - (MAX_CUSTOM_DAYS - 1));
  const max = isoOfDay(today);
  const [start, setStart] = useState(props.from === null ? max : isoOfDay(props.from));
  const [end, setEnd] = useState(props.to === null ? max : isoOfDay(props.to));
  const [error, setError] = useState("");
  const fromId = useId();
  const toId = useId();

  // The form exists only while the dialog is open: start with the first date focused.
  useEffect(() => {
    document.getElementById(fromId)?.focus();
  }, [fromId]);

  const submit = (e: Event) => {
    e.preventDefault();
    const problem = checkRange(start, end, { min, max });
    if (problem) {
      setError(problem);
      return;
    }
    const a = dayOfIso(start);
    const b = dayOfIso(end);
    if (a === null || b === null) return;
    props.onClose();
    props.onApply(a, b);
  };

  return (
    <form novalidate onSubmit={submit}>
      <div class="dialog__body">
        <div class="custom-picker__fields">
          <div class="field">
            <label class="field__label" for={fromId}>
              From
            </label>
            <input
              class="input"
              id={fromId}
              name="from"
              type="date"
              min={min}
              max={max}
              value={start}
              onInput={(e) => setStart((e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="field">
            <label class="field__label" for={toId}>
              To
            </label>
            <input
              class="input"
              id={toId}
              name="to"
              type="date"
              min={min}
              max={max}
              value={end}
              onInput={(e) => setEnd((e.target as HTMLInputElement).value)}
            />
          </div>
        </div>
        <p class="custom-picker__note">Dates are in {props.zoneName}.</p>
        <p class="custom-picker__error" role="alert">
          {error}
        </p>
      </div>
      <div class="dialog__footer">
        <button type="button" class="button button--secondary" onClick={props.onClose}>
          Cancel
        </button>
        <button type="submit" class="button button--primary">
          Apply
        </button>
      </div>
    </form>
  );
}
