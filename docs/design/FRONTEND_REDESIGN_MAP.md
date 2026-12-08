# VORNIX frontend design map

## Art direction

VORNIX should feel like a specialist trading firm that publishes its evaluation terms clearly. Use solid charcoal `#181716`, warm stone `#292622`, ivory `#F5F0E7`, muted stone `#C8BFB1`, and brass `#D8AC72` for primary actions. Use solid surfaces throughout. Keep Barlow headings and Inter body text. Use tabular figures for fees, limits, balances, and admin tables. Green, amber, and red represent actual states.

## Research applied to the customer journey

- FTMO places account sizes, target, loss limits, and fees in a comparison table. VORNIX applies the same information order to its own rules and fee. [FTMO comparison](https://ftmo.com/en/futures/comparison-table/)
- Topstep separates the hard loss limit from objectives. VORNIX labels loss headroom separately from target progress in the trader view. [Topstep trading parameters](https://help.topstep.com/en/articles/8284197-trading-combine-parameters)
- The5ers explains program-specific conditions in a dedicated rules area. VORNIX keeps a full rulebook reachable from the selected offer. [The5ers High Stakes rules](https://the5ers.com/faqs/what-are-the-general-rules-for-the-high-stakes-program/)

The homepage pairs a dark graphite green editorial panel with an ivory artwork panel. Five machined plates form the VORNIX mark on a dark plinth. Graphite, sage steel, and copper edges distinguish the layers as the sculpture turns. The loop pauses off-screen and when the tab is hidden. Visitors can pause it. A static layered mark serves reduced motion and devices without WebGL. Checkout, account and admin screens use solid surfaces and stable controls.

## Pages and user decisions

| Page | Information in order | Primary action | Status |
|---|---|---|---|
| Home | Simulated MT5 description → program summary → comparison → process → profile | Compare account sizes | New hero and program deep links applied |
| Program catalogue | Program and size → exact fee → phase rules and minimum days → stock readiness → terms | Buy selected evaluation | Refined page header and selected-offer summary. Existing price, rules, and stock logic retained |
| Trading rules | Program selector → stage limits → calculation examples → review process | Open matching program | Existing rulebook retained. Check wording and units against the risk engine |
| Signup and sign-in | One step at a time, with a destination preserved after verification | Continue to checkout or dashboard | Existing email and password flow retained. Align spacing and feedback in the redesign pass |
| Checkout | Program and fee → network and exact amount → public sender address → QR/address → confirmation or preparation | Create or check the payment | Existing direct-wallet flow retained. Verify all payment states before visual changes |
| Trader workspace | Current evaluation → next action → recent evaluation records → account activity, support, and payments | View evaluation activity | Activity detail added. Extend the new hierarchy across the workspace after verification |
| Admin | Operational health → orders needing attention → inventory, monitoring, risk review and customer care | Resolve the item requiring attention | Existing operational screens retained. Prioritize consistent filters and actionable empty states |

### Layout map

```text
Desktop homepage             Phone homepage
Brand    Programs     Login  Brand       Menu
Headline  |  3D emblem       Headline
Two actions                  Compare sizes
Published program summary    How it works
Comparison rows              Emblem
Enrollment steps             Program rows
                             Enrollment steps

Trader detail                Admin operations
Program and stage            Status and action queue
Assignment timeline          Search and filters
MT5 metrics                  Results table
Positions and recent deals   Detail and audited action
Warnings and findings
```

Use one main action for each decision, place the full fee and material rules before payment, keep stock preparation visible, and show real progress from the customer's records. Avoid countdowns, invented scarcity, implied returns, or fake activity. Encourage an informed choice with clear comparisons, a free profile, and an understandable next step.

## Device acceptance checks

- Check 320 and 390 px phones, 768 px tablets, 1024 px laptops, and 1440 and 1920 px desktops in Playwright. Also check a short landscape viewport where menus and controls can become cramped.
- Keep primary actions readable and reachable by keyboard and touch. Tables may scroll inside a named region. The page itself should not scroll horizontally.
- Verify catalogue selection, fees, sign-in return, checkout state, support replies, and evaluation activity. Check empty, overdue, failed and unavailable states with real records or clearly isolated test fixtures.
- Confirm reduced motion and static fallback. Inspect the actual WebGL scene separately when the browser provides a context.
