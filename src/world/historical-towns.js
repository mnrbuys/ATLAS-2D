// Approximate historic cores, using familiar names for navigation. Coordinates
// are longitude, latitude. See docs/historical-settlements.md for evidence.
// Order is part of the generated world (town seeds and saved demolitions).
export const historicalTowns = [
  ["winchester", "Winchester", "Wessex", "castle", -1.313, 51.061],
  ["london", "London", "Thames", "castle", -.098, 51.514],
  ["canterbury", "Canterbury", "Kent", "tower", 1.081, 51.280],
  ["bristol", "Bristol", "Avon", "house", -2.591, 51.455],
  ["york", "York", "Vale of York", "castle", -1.082, 53.961],
  ["ely", "Ely", "Fenland", "tower", .264, 52.398],
  ["edinburgh", "Edinburgh", "Lothian", "castle", -3.200, 55.949],
  ["inverness", "Inverness", "Great Glen", "house", -4.225, 57.476],

  ["exeter", "Exeter", "Devon", "tower", -3.531, 50.723],
  ["bath", "Bath", "Avon", "tower", -2.359, 51.381],
  ["wilton", "Wilton", "Wessex", "house", -1.863, 51.080],
  ["southampton", "Southampton", "Solent", "house", -1.405, 50.900],
  ["chichester", "Chichester", "Sussex", "house", -.779, 50.837],
  ["lewes", "Lewes", "Sussex", "house", .009, 50.873],
  ["dover", "Dover", "Kent", "house", 1.312, 51.126],
  ["rochester", "Rochester", "Medway", "tower", .503, 51.389],
  ["wallingford", "Wallingford", "Thames", "house", -1.126, 51.600],
  ["oxford", "Oxford", "Thames", "house", -1.258, 51.752],
  ["colchester", "Colchester", "Essex", "house", .901, 51.890],
  ["ipswich", "Ipswich", "Suffolk", "house", 1.156, 52.055],
  ["thetford", "Thetford", "East Anglia", "house", .748, 52.410],
  ["norwich", "Norwich", "Norfolk", "house", 1.296, 52.632],
  ["cambridge", "Cambridge", "River Cam", "house", .114, 52.210],
  ["gloucester", "Gloucester", "Severn", "tower", -2.246, 51.866],
  ["hereford", "Hereford", "Wye", "tower", -2.716, 52.054],
  ["worcester", "Worcester", "Severn", "tower", -2.220, 52.189],
  ["shrewsbury", "Shrewsbury", "Severn", "house", -2.753, 52.708],
  ["chester", "Chester", "Dee", "house", -2.892, 53.190],
  ["tamworth", "Tamworth", "Mercia", "castle", -1.697, 52.633],
  ["leicester", "Leicester", "River Soar", "house", -1.141, 52.634],
  ["stamford", "Stamford", "Welland", "house", -.478, 52.652],
  ["nottingham", "Nottingham", "Trent", "house", -1.143, 52.951],
  ["lincoln", "Lincoln", "Witham", "house", -.539, 53.234],
  ["ripon", "Ripon", "River Ure", "tower", -1.520, 54.135],
  ["durham", "Durham", "Wear", "tower", -1.576, 54.774],
  ["bamburgh", "Bamburgh", "Northumbria", "castle", -1.710, 55.609],

  ["llandaff", "Llandaff", "Glamorgan", "tower", -3.218, 51.495],
  ["st-davids", "St Davids", "Dyfed", "tower", -5.269, 51.882],
  ["bangor", "Bangor", "Gwynedd", "tower", -4.128, 53.227],
  ["glasgow", "Glasgow", "Clyde", "tower", -4.234, 55.863],
  ["dumbarton", "Dumbarton", "Clyde", "castle", -4.562, 55.937],
  ["scone", "Scone", "Tay", "castle", -3.438, 56.425],
  ["st-andrews", "St Andrews", "Fife", "tower", -2.789, 56.340],
  ["dunkeld", "Dunkeld", "Tay", "tower", -3.588, 56.565],
].map(([id,name,kind,icon,lon,lat]) => ({id,name,kind,icon,lon,lat}));

// Consecutive stops are regional links. The terrain solver chooses the actual
// alignment. Explicit corridors avoid a dense web of every nearby pair.
const corridors = [
  "exeter bath bristol gloucester worcester shrewsbury chester bangor",
  "exeter wilton winchester southampton chichester lewes canterbury dover",
  "bath wilton", "winchester wallingford oxford gloucester",
  "chichester winchester london rochester canterbury", "lewes london wallingford",
  "london colchester ipswich norwich thetford ely cambridge london",
  "ipswich thetford", "colchester cambridge", "cambridge stamford lincoln",
  "st-davids llandaff gloucester hereford shrewsbury", "hereford worcester",
  "oxford tamworth leicester stamford", "worcester tamworth shrewsbury",
  "chester tamworth nottingham lincoln york ripon durham bamburgh edinburgh",
  "leicester nottingham york", "edinburgh glasgow dumbarton",
  "glasgow scone dunkeld inverness", "scone st-andrews",
];
export const townLinks = corridors.flatMap(line => {
  const stops = line.split(" ");
  return stops.slice(1).map((stop,i) => [stops[i],stop]);
});
