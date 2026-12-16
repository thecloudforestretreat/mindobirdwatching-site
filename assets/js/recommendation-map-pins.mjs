export const mindoSign = [-0.052606467476981666, -78.77468471581238];

// Use public lodging or arrival pins and keep the source with each location.
// Location sources checked on 2026-12-16. Keep the chalet point approximate for the multi-stay listing.
export const lodgingPins = {
  terrabambu: {
    point: [-0.0598926, -78.771876],
    source: 'https://terrabambu.com/contacto/',
    // Coordinates from the named map on the lodge’s contact page.
    walk: {
      // OpenStreetMap pedestrian routing checked 2026-12-16.
      // Valhalla 1,729 m / 1,589 s. OSRM Foot 1,724 m / 1,482 s.
      minutes: [25, 30],
      meters: [1720],
      route: [
        [-0.059893, -78.771782], [-0.060102, -78.771782], [-0.060209, -78.771521],
        [-0.060424, -78.771341], [-0.060724, -78.771102], [-0.060918, -78.770911],
        [-0.061, -78.770767], [-0.061062, -78.770557], [-0.0611, -78.770426],
        [-0.061098, -78.770359], [-0.061062, -78.770264], [-0.060925, -78.770202],
        [-0.060692, -78.770224], [-0.060428, -78.770357], [-0.059972, -78.770812],
        [-0.059703, -78.770977], [-0.059617, -78.771148], [-0.059528, -78.771184],
        [-0.059191, -78.771026], [-0.059002, -78.771026], [-0.058842, -78.771183],
        [-0.058776, -78.771487], [-0.058544, -78.771942], [-0.058478, -78.772373],
        [-0.05821, -78.77287], [-0.05802, -78.773382], [-0.057978, -78.773743],
        [-0.057901, -78.774117], [-0.057669, -78.77455], [-0.057488, -78.774921],
        [-0.057435, -78.774974], [-0.057186, -78.774975], [-0.057035, -78.774866],
        [-0.05653, -78.774459], [-0.056352, -78.774334], [-0.056249, -78.7742],
        [-0.056172, -78.774038], [-0.056033, -78.773876], [-0.055878, -78.773723],
        [-0.055707, -78.77356], [-0.055646, -78.773522], [-0.05556, -78.773492],
        [-0.055291, -78.773496], [-0.055156, -78.773519], [-0.054937, -78.773699],
        [-0.054804, -78.773915], [-0.054683, -78.7741], [-0.054454, -78.774452],
        [-0.054169, -78.774719], [-0.05409, -78.774777], [-0.053845, -78.774809],
        [-0.053717, -78.774802], [-0.053582, -78.774762], [-0.053229, -78.774664],
        [-0.052981, -78.77448], [-0.052787, -78.774352], [-0.052678, -78.774279],
        [-0.052491, -78.774566], [-0.052628, -78.774649],
      ],
    },
  },
  'mindo-glambird': {
    point: [-0.0564683, -78.7721405],
    source: 'https://maps.app.goo.gl/i8bTXGYY41vxEbdX7', // Map linked by the lodge.
    walk: {
      // OSM pedestrian routing checked 2026-12-16. Valhalla returned 809 m / 611 s,
      // and FOSSGIS OSRM Foot returned 1097 m / 878 s using a different access point.
      // The line shows the Valhalla route. The exact guest entrance is unconfirmed.
      minutes: [10, 15],
      meters: [800, 1100],
      route: [
        [-0.056598, -78.772122], [-0.056594, -78.772091], [-0.056541, -78.771512],
        [-0.056396, -78.771165], [-0.056232, -78.771323], [-0.056069, -78.771453],
        [-0.055714, -78.771576], [-0.05564, -78.77162], [-0.055448, -78.772116],
        [-0.055389, -78.772255], [-0.055105, -78.772082], [-0.054491, -78.772928],
        [-0.054209, -78.773288], [-0.053487, -78.774258], [-0.05341, -78.774383],
        [-0.053229, -78.774664], [-0.052981, -78.77448], [-0.052787, -78.774352],
        [-0.052678, -78.774279], [-0.052491, -78.774566], [-0.052628, -78.774649],
      ],
    },
  },
  mindoloft: {
    point: [-0.0680533, -78.7717839],
    source: 'https://maps.app.goo.gl/bo7MMTx36xdZZgoa6',
    // Map supplied by the host.
  },
  'cabanas-armonia': {
    point: [-0.054828999233723, -78.776379970554],
    source: 'https://www.mindocabanasarmonia.com/en/location',
    // Coordinates from the property’s official location page.
    walk: {
      // OpenStreetMap pedestrian routing checked 2026-12-16.
      // Valhalla 438 m / 327 s. OSRM Foot 437 m / 350 s.
      minutes: [5, 6],
      meters: [440],
      route: [
        [-0.054809, -78.776379], [-0.05482, -78.77618], [-0.054792, -78.775879],
        [-0.054778, -78.775726], [-0.054747, -78.775491], [-0.054585, -78.77548],
        [-0.053981, -78.775446], [-0.053908, -78.775443], [-0.053448, -78.775396],
        [-0.053389, -78.775385], [-0.053269, -78.775356], [-0.05304, -78.775235],
        [-0.052966, -78.775195], [-0.052913, -78.775164], [-0.052824, -78.775166],
        [-0.052644, -78.77504], [-0.052325, -78.774823], [-0.052491, -78.774566],
        [-0.052628, -78.774649],
      ],
    },
  },
  'el-septimo-paraiso': {
    point: [-0.0306104, -78.7634382],
    source: 'https://maps.app.goo.gl/dDa3Ei5smYm4x6iG7',
    // Map linked on the lodge’s website.
  },
  sachatamia: {
    point: [-0.0264877, -78.7593521],
    source: 'https://www.sachatamia.com/',
    // Coordinates from the lodge’s named map at km 78.
  },
  'casa-de-vista-alta': {
    point: [-0.069016, -78.77136],
    source: 'https://mindo.info/en/accommodation/casa-de-vista-alta',
    // Tourism directory point corroborated by the official map and OSM node 11144573385.
  },
  'bellavista-cloud-forest': {
    point: [-0.0169167, -78.6810297],
    source: 'https://bellavistacloudforest.com/contacto/',
    // Endpoint of the lodge’s published driving directions.
  },
  'mindo-eco': {
    point: [-0.04467, -78.77103],
    source: 'https://www.ehotelsreviews.com/mindo-eco-chalet-578632-en',
    // Approximate point for the chalet only. The suite and glamping have separate listings.
    landmark: 'Mindo Eco Chalet',
    approximate: true,
    url: 'https://www.airbnb.com/rooms/6013792',
  },
  'roca-mia': {
    point: [-0.0845625, -78.7404375],
    source: 'https://rocamiamindo.com/en/',
    // Coordinates of the reserve’s named map linked from its official site.
  },
  'royal-river-suites': {
    point: [-0.0568896, -78.7701091],
    source: 'https://www.google.com/travel/hotels/entity/CgoIuqvFh7Dh3Zo0EAE',
    // Named map listing, matched to the published Yaguira address.
    walk: {
      // OpenStreetMap pedestrian routing checked 2026-12-16.
      // Valhalla 828 m / 598 s. OSRM Foot 840 m / 672 s using a different route.
      minutes: [10, 12],
      meters: [840],
      route: [
        [-0.056879, -78.770104], [-0.056842, -78.770192], [-0.056396, -78.771165],
        [-0.056232, -78.771323], [-0.056069, -78.771453], [-0.055714, -78.771576],
        [-0.05564, -78.77162], [-0.055449, -78.772116], [-0.055389, -78.772255],
        [-0.055105, -78.772082], [-0.054491, -78.772928], [-0.054324, -78.772773],
        [-0.054188, -78.77266], [-0.053965, -78.772494], [-0.053911, -78.772476],
        [-0.053862, -78.772498], [-0.053613, -78.772847], [-0.053356, -78.77319],
        [-0.053151, -78.773488], [-0.052905, -78.773846], [-0.052857, -78.773938],
        [-0.052678, -78.774279], [-0.052491, -78.774566], [-0.052628, -78.774649],
      ],
    },
  },
  'toucan-platinum-suites': {
    point: [-0.0536687, -78.7727984],
    source: 'https://www.mindo.info/en/accommodation/toucan-platinum-suites-aparthotel',
    // Tourism directory point cross-checked against the named Google Maps listing.
    walk: {
      // OpenStreetMap pedestrian routing checked 2026-12-16.
      // Valhalla 254 m / 188 s. OSRM Foot 254 m / 203 s.
      minutes: [3, 4],
      meters: [250],
      route: [
        [-0.053655, -78.772788], [-0.053613, -78.772847], [-0.053356, -78.77319],
        [-0.053151, -78.773488], [-0.052905, -78.773846], [-0.052857, -78.773938],
        [-0.052678, -78.774279], [-0.052491, -78.774566], [-0.052628, -78.774649],
      ],
    },
  },
};

// Additional public listing locations belong on the detail map without adding a hub card.
export const lodgingDetailPins = {
  'mindo-eco': [
    {
      point: [-0.04822, -78.77133],
      landmark: 'Mindo Eco Suite',
      approximate: true,
      source: 'https://www.gites.fr/gites_mindo-eco-suite-rio-y-cascadas_mindo_h4373984_es.htm',
      url: 'https://www.airbnb.com/rooms/44239092',
      // Public listing coordinates corroborated on 2026-12-16. Guests should confirm the arrival point with the host.
    },
  ],
};

export function distanceFromSign([latitude, longitude]) {
  const radians = Math.PI / 180;
  const deltaLatitude = (latitude - mindoSign[0]) * radians;
  const deltaLongitude = (longitude - mindoSign[1]) * radians;
  const arc = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(mindoSign[0] * radians) * Math.cos(latitude * radians)
    * Math.sin(deltaLongitude / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(arc));
}
