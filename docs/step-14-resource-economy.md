# Step 14 — Resource economy

Open a finished building in your village to manage supplies.

- **Supply priority** sets which workshops and taverns can claim ingredients first. High goes before Normal, then Low. Within a tier, a workplace short of a batch goes before one topping up its buffer. Existing trips keep their claims.
- **Collect** lets a small or large storehouse pick up one product or all goods. The filter affects future collection trips. Other buildings can still take any goods the store holds. Storekeepers collect from producers after the workshops have made their claims.
- **Village limit** sets a shared ceiling for the selected product across the village. Choose Unlimited, 12, 24, 60 or 120. A producer waits if its next whole batch would exceed the limit. It keeps its progress and ingredients. Lowering the limit leaves existing stock intact.
- **Village stock** shows finished goods, the quantity claimed by workers and any limit. Claimed goods remain in the source until delivery. Inputs already delivered to a workplace are excluded. The inspector also lists ingredient sources and incoming loads.

For example, set a flour limit of 12 at a windmill. With 10 flour in storage, either the windmill or a water mill can make one more batch of two. Moving it into storage leaves the total at 12. As soon as a baker takes two flour, another batch fits.

## Simulation and saves

Each village rebuilds its claims from active haulage trips before scheduling new ones. Workers skip fully claimed sources before pathfinding. Handover checks the actual quantity remaining and the destination capacity. Other uses such as household consumption can still reduce stock in transit. Both storehouse sizes share the same collection rules.

Production shares a remaining allowance per product after deliveries. Each completed batch debits it immediately, including during fast-forward. Limits apply to production recipes. Harvests, garden yields and slaughter retain their existing rules.

Version 1 saves keep the new settings. Older saves use Normal priority, unrestricted collection and unlimited production. Trips restart after loading with the physical stock still at its source.

## Verification

Run `node --test tests/*.test.js` and `node tests/settlement-benchmark.mjs`. The resource economy tests cover competing deliveries, interrupted trips, routing, store filters, capacity, shared limits, a bread supply chain, save compatibility and inspector controls using a simulated DOM.
