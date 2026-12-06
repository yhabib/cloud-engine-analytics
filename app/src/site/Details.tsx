import { useRef, useState } from "preact/hooks";
import { Dialog } from "../components/Dialog.tsx";
import { csvFileName, csvText, filterRows } from "../lib/details.ts";
import { grouped, shares } from "../lib/ledger.ts";

export type DetailRow = { name: string; value: number };

export type DetailsProps = {
  title: string;
  dimension: string;
  nameLabel: string;
  valueLabel: string;
  rows: DetailRow[];
  shared?: boolean;
  percent?: boolean;
  site: string;
  from: number;
  to: number;
};

const SHARE_LABEL = "Share (%)";

export function Details(props: DetailsProps) {
  const { title, dimension, nameLabel, valueLabel, rows, shared = true, percent = false, site, from, to } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  const percentages = open && shared ? shares(rows.map((row) => row.value)) : [];
  const visible = open
    ? filterRows(
        rows.map((row, index) => ({ ...row, index, share: percentages[index] })),
        query,
      )
    : [];

  function downloadCsv() {
    const headers = shared ? [nameLabel, valueLabel, SHARE_LABEL] : [nameLabel, valueLabel];
    const records = visible.map(({ name, value, share }) => (shared ? [name, value, share] : [name, value]));
    const blob = new Blob(["\uFEFF", csvText(headers, records)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(site, dimension, from, to);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <>
      <button
        ref={trigger}
        class="button button--sm ledger-details"
        type="button"
        aria-label={`Details: ${title}`}
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        Details
      </button>
      <Dialog
        open={open}
        title={title}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <div class="dialog__body details-body">
          <label class="field details-search">
            <span class="field__label">Search</span>
            <input
              ref={search}
              class="input"
              type="search"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== "Tab" || !event.shiftKey) return;
                event.preventDefault();
                close.current?.focus();
              }}
            />
          </label>
          <div class="table-wrap details-table">
            <table class="table">
              <thead>
                <tr>
                  <th scope="col">{nameLabel}</th>
                  <th class="num" scope="col">
                    {valueLabel}
                  </th>
                  {shared && (
                    <th class="num" scope="col">
                      {SHARE_LABEL}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.map(({ name, value, share, index }) => (
                  <tr key={index}>
                    <td>{name}</td>
                    <td class="num">{percent ? `${value}%` : grouped(value)}</td>
                    {shared && <td class="num">{share}%</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <form method="dialog" class="dialog__footer details-footer">
          <span role="status">
            {visible.length} of {rows.length} rows
          </span>
          <button class="button" type="button" onClick={downloadCsv}>
            Download CSV
          </button>
          <button
            ref={close}
            class="button"
            type="submit"
            onKeyDown={(event) => {
              if (event.key !== "Tab" || event.shiftKey) return;
              event.preventDefault();
              search.current?.focus();
            }}
          >
            Close
          </button>
        </form>
      </Dialog>
    </>
  );
}
