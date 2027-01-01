import type { ComponentChildren, ComponentType } from "preact";
import { useRef, useState } from "preact/hooks";
import { NARROW_ROWS, PANEL_ROWS } from "./BarList.tsx";

export type DetailRow = { name: string; value: number | null };

export type DetailsProps<Row extends DetailRow = DetailRow> = {
  title: string;
  // The text of the link, in place of "All 48 pages". Without it, a panel that shows each row has no link.
  label?: string;
  // A column before the name.
  lead?: { label: string; text: (row: Row) => string };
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
  // Shown under the table in the dialog.
  note?: ComponentChildren;
  shared?: boolean;
  percent?: boolean;
  site: string;
  from: number;
  to: number;
};

export function Details<Row extends DetailRow>(props: DetailsProps<Row>) {
  const { title, rows } = props;
  const { noun = title.toLowerCase() } = props;
  // The dialog is loaded on the first click, so it stays out of the start JS.
  const [Dialog, setDialog] = useState<ComponentType<
    DetailsProps<Row> & { open: boolean; onClose: () => void }
  > | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!rows.length || (!props.label && rows.length <= NARROW_ROWS)) return null;
  return (
    <>
      <button
        ref={trigger}
        class={!props.label && rows.length <= PANEL_ROWS ? "ledger-more ledger-more--narrow" : "ledger-more"}
        type="button"
        onClick={async () => {
          const loaded = Dialog ?? (await import("./DetailsDialog.tsx")).default;
          setDialog(() => loaded as ComponentType<DetailsProps<Row> & { open: boolean; onClose: () => void }>);
          setOpen(true);
        }}
      >
        {props.label ?? `All ${rows.length} ${rows.length === 1 ? noun.replace(/ies$/, "y").replace(/s$/, "") : noun}`}{" "}
        <span aria-hidden="true">→</span>
      </button>
      {Dialog && (
        <Dialog
          {...props}
          open={open}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
