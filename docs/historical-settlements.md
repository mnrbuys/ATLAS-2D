# Settlements and roads in the 1066 atlas

New games start with 44 NPC settlements and 61 regional connections. Open **Places** to search by settlement or district. Choose a settlement and expand **Roads from** to see direct neighbours and estimated walking times. Select a destination to follow the connection.

Older saves retain their original eight-town network. The game stores demolished buildings, fields and roads by their position in the generated map. Keeping the original layout prevents removals from affecting unrelated sites or new roads from running through a player's hamlet. Saving again preserves that choice.

## Historical scope

The catalogue in `src/world/historical-towns.js` uses familiar names and approximate coordinates for historic centres. It includes boroughs, ports, royal sites and religious communities. Towns use the same village-building system across Britain. Their buildings, streets, fields and sizes are gameplay representations. The road corridors describe travel between settlements. The game chooses alignments and crossings from its relief and water model.

The game projects each centre onto the atlas and chooses nearby dry ground. Every road into a town shares that junction with its local streets and map marker. At Dumbarton, the approach stays on the north bank of the Clyde near the rock. Distances in the survey measure offsets from these chosen geographic anchors on the game's map projection.

## Historical references

- [Open Domesday](https://opendomesday.org/), including [Shrewsbury](https://opendomesday.org/place/SJ4912/shrewsbury/) and [Lewes](https://opendomesday.org/place/TQ4110/lewes/), provides settlement locations and records. The 1086 survey includes retrospective information for 1066. [The ranking of provincial towns](https://www.buildinghistory.org/town-rank.shtml) discusses coverage and missing towns.
- [Medieval Suffolk](https://www.cambridge.org/core/books/abs/medieval-suffolk/towns-and-the-urban-environment/445852D57E19C8685ED6C757EAB03AE8) describes Ipswich in 1066. [English Heritage](https://www.english-heritage.org.uk/visit/places/dover-castle/history-and-stories/history-dover/) records the port of Dover. Historic England documents [Tamworth's burh](https://historicengland.org.uk/listing/heritage-gateway/results/record/327e063c-c604-4fab-b973-b2566fb68559/MST1151) and [early Ripon](https://historicengland.org.uk/local/locations/ripon/).
- The cathedral histories for [Llandaff](https://www.llandaffcathedral.org.uk/discover-the-cathedral/history-of-the-cathedral/), [St Davids](https://www.stdavidscathedral.org.uk/discover/history/medieval-cult) and [Bangor](https://bangorcathedral.churchinwales.org.uk/bangor1500/) describe the origins of these Welsh religious centres.
- Historic Environment Scotland covers [Dunkeld](https://www.historicenvironment.scot/visit/all/dunkeld-cathedral/history-and-stories/), [St Andrews](https://www.historicenvironment.scot/visit/all/st-andrews-cathedral/), [Glasgow](https://www.historicenvironment.scot/visit/all/glasgow-cathedral/history-and-stories/) and [Dumbarton](https://www.historicenvironment.scot/visit/all/dumbarton-castle/history-and-stories/). The [Geological Society of Glasgow](https://geologyglasgow.org.uk/sites/dumbarton-rock/) locates Dumbarton Rock.

## Verification

Run `node --test tests/*.test.js` for the unit suite. Run `node tests/town-survey.mjs` to generate the full world with the shipped rasters, road painter and placement rules. Repeat with `--fallback` for procedural terrain and `--legacy` for the original map. The survey checks road counts, travel times, shared endpoints, NPC buildings, fields and distance from each anchor.
