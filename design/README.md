# Design

These files are the visual reference for the dashboard and the landing page. The product does not load them.

## The ledger

`ledger/` holds the approved redesign of the dashboard.

- `ledger/mock.html`: the reference mock of `/sites` and `/sites/<id>`. Open it in a browser. It needs no network.
- `ledger/direction.md`: the tokens, the type scale, the chart and map style, motion and states.
- `ledger/plan.md`: the split into PRs, in order.
- `ledger/audit.md`: the problems of the old dashboard that the redesign fixes.
- `ledger/screens/`: screenshots of the mock.

If the mock and `dashboard-mock.html` disagree, the mock in `ledger/` wins.

## The panels

`panels/` holds the direction that follows the ledger: the standard dashboard shape, with panels, a data colour and filled row bars.

- `panels/direction.md`: the target shape, the exact rules, and the list of what leaves and what stays.

If `panels/` and `ledger/` disagree, `panels/` wins.
