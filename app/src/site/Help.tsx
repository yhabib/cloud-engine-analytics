import { Dialog } from "../components/Dialog.tsx";
import { SITE_SHORTCUT_ROWS } from "../lib/shortcuts.ts";

// The list of shortcuts, with the switch for the single keys.
export function Help(props: {
  open: boolean;
  onClose: () => void;
  singleKeys: boolean;
  onSingleKeys: (on: boolean) => void;
}) {
  const { open, onClose, singleKeys, onSingleKeys } = props;
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts">
      <div class="dialog__body">
        <dl class="keys-list">
          <dt>Jump to a site, a period, a panel or a setting</dt>
          <dd>
            <kbd class="keys-key">Ctrl</kbd>
            <kbd class="keys-key">K</kbd>
          </dd>
          {SITE_SHORTCUT_ROWS.map(([label, keys]) => (
            <>
              <dt>{label}</dt>
              <dd>
                {keys.map((k) => (
                  <kbd class="keys-key">{k}</kbd>
                ))}
              </dd>
            </>
          ))}
        </dl>
        <label class="keys-switch">
          <input
            type="checkbox"
            role="switch"
            aria-checked={singleKeys}
            class="switch"
            checked={singleKeys}
            onChange={(e) => onSingleKeys((e.target as HTMLInputElement).checked)}
          />{" "}
          Single-key shortcuts
        </label>
      </div>
      <div class="dialog__footer">
        <button type="button" class="button button--secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
