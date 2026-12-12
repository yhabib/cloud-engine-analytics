import { useRef, useState } from "preact/hooks";
import { Dialog } from "../components/Dialog.tsx";
import { csvFileName, csvText, filterRows } from "../lib/details.ts";
import { grouped, shares } from "../lib/ledger.ts";

export type DetailRow = { name: string; value: number | null };

export type DetailsProps<Row extends DetailRow = DetailRow> = {
  title: string;
  // The plural in the foot link, "All 48 pages". Defaults to the lower case title.
  noun?: string;
  dimension: string;
  nameLabel: string;
  valueLabel: string;
  csvValueLabel?: string;
  valueText?: (value: Row["value"]) => string;
  extraColumns?: {
    label: string;
    text: (row: Row) => string;
    csv: (row: Row) => string | number;
  }[];
  rows: Row[];
  shared?: boolean;
  percent?: boolean;
  site: string;
  from: number;
  to: number;
};

const SHARE_LABEL = "Share (%)";

export function Details<Row extends DetailRow>(props: DetailsProps<Row>) {
  const { title, dimension, nameLabel, valueLabel, rows, shared = true, percent = false, site, from, to } = props;
  const { noun = title.toLowerCase(), csvValueLabel = valueLabel, valueText, extraColumns = [] } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  const percentages = open && shared ? shares(rows.map((row) => row.value ?? 0)) : [];
  const visible = open
    ? filterRows(
        rows.map((row, index) => ({
          name: row.name,
          row,
          index,
          share: percentages[index],
        })),
        query,
      )
    : [];

  function downloadCsv() {
    const headers = [
      nameLabel,
      csvValueLabel,
      ...(shared ? [SHARE_LABEL] : []),
      ...extraColumns.map((col) => col.label),
    ];
    const records = visible.map(({ name, row, share }) => [
      name,
      row.value ?? "",
      ...(shared ? [share] : []),
      ...extraColumns.map((col) => col.csv(row)),
    ]);
    const blob = new Blob(["\uFEFF", csvText(headers, records)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(site, dimension, from, to);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  if (!rows.length) return null;
  return (
    <>
      <button
        ref={trigger}
        class="ledger-more"
        type="button"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        All {rows.length} {noun} <span aria-hidden="true">→</span>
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
                  {extraColumns.map(({ label }) => (
                    <th class="num" scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map(({ name, row, share, index }) => (
                  <tr key={index}>
                    <td>{name}</td>
                    <td class="num">
                      {row.value === null
                        ? ""
                        : (valueText?.(row.value) ?? (percent ? `${row.value}%` : grouped(row.value)))}
                    </td>
                    {shared && <td class="num">{share}%</td>}
                    {extraColumns.map((col) => (
                      <td class="num" key={col.label}>
                        {col.text(row)}
                      </td>
                    ))}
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
