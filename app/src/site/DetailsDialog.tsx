import { useEffect, useRef, useState } from "preact/hooks";
import { Dialog } from "../components/Dialog.tsx";
import { csvFileName, csvText, filterRows } from "../lib/details.ts";
import { grouped, shares } from "../lib/ledger.ts";
import type { DetailRow, DetailsProps } from "./Details.tsx";

// The CSV has the unit in its head, because its cells are plain numbers.
const SHARE_CSV_LABEL = "Share (%)";

// The dialog with every row, a search box and the CSV download. Loaded when first opened.
export default function DetailsDialog<Row extends DetailRow>(
  props: DetailsProps<Row> & { open: boolean; onClose: () => void },
) {
  const {
    title,
    dimension,
    nameLabel,
    valueLabel,
    rows,
    shared = true,
    percent = false,
    site,
    from,
    to,
    onClose,
    open,
  } = props;
  const { csvValueLabel = valueLabel, valueText, extraColumns = [], lead } = props;
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  const search = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  const percentages = open && shared ? shares(rows.map((row) => row.value ?? 0)) : [];
  const visible = !open
    ? []
    : filterRows(
        rows.map((row, index) => ({
          name: row.name,
          row,
          index,
          share: percentages[index],
        })),
        query,
      );

  function downloadCsv() {
    const headers = [
      ...(lead ? [lead.label] : []),
      nameLabel,
      csvValueLabel,
      ...(shared ? [SHARE_CSV_LABEL] : []),
      ...extraColumns.map((col) => col.label),
    ];
    const records = visible.map(({ name, row, share }) => [
      ...(lead ? [lead.text(row)] : []),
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

  return (
    <Dialog open={open} title={title} onClose={onClose}>
      <div class="dialog__body details-body">
        <label class="field details-search">
          <span class="field__label">Search</span>
          <input
            ref={search}
            class="input"
            type="search"
            placeholder="Search"
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Tab" || !event.shiftKey) return;
              event.preventDefault();
              close.current?.focus();
            }}
          />
        </label>
        {/* A scroll region: the keyboard needs a stop to scroll it. */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys scroll it */}
        <section class="table-wrap details-table" aria-label={`${title}: all rows`} tabIndex={0}>
          <table class="table">
            <thead>
              <tr>
                {lead && <th scope="col">{lead.label}</th>}
                <th scope="col">{nameLabel}</th>
                <th class="num" scope="col">
                  {valueLabel}
                </th>
                {shared && (
                  <th class="num" scope="col">
                    Share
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
                  {lead && <td>{lead.text(row)}</td>}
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
        </section>
        {props.note ? <p class="details-note">{props.note}</p> : null}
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
  );
}
