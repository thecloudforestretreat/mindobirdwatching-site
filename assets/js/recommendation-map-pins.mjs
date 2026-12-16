export const mindoSign = [-0.052606467476981666, -78.77468471581238];

// Use public lodging or arrival pins and keep the source with each location.
// Private rentals without a public arrival pin can use an approximate point.
export const lodgingPins = {
  terrabambu: {
    point: [-0.059974, -78.772035],
    source: 'https://mindo.info/en/accommodation/terrabambu',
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
    source: 'https://mindobirdwatching.com/recommendations/mindoloft/',
  },
  'cabanas-armonia': {
    point: [-0.05494, -78.77642],
    source: 'https://www.openstreetmap.org/node/9402487364',
  },
  'el-septimo-paraiso': {
    point: [-0.03026, -78.76389],
    source: 'https://www.openstreetmap.org/node/2284430447',
  },
  sachatamia: {
    point: [-0.026389, -78.759444],
    source: 'https://mindo.info/en/accommodation/sachatamia-lodge',
  },
  'casa-de-vista-alta': {
    point: [-0.069016, -78.77136],
    source: 'https://mindo.info/en/accommodation/casa-de-vista-alta',
  },
  'bellavista-cloud-forest': {
    point: [-0.01617, -78.68108],
    source: 'https://www.mammalwatching.com/wp-content/uploads/2023/12/Bird_Mammal_tripreport_Ecuador_2023_06_V2.pdf#page=44',
  },
  'mindo-eco': {
    point: [-0.045, -78.771],
    landmark: 'Mindo Eco Chalet',
    approximate: true,
    source: 'https://www.ehotelsreviews.com/mindo-eco-chalet-578632-en',
  },
  'roca-mia': {
    point: [-0.084350, -78.740378],
    source: 'https://www.openstreetmap.org/node/13191349765',
  },
  'royal-river-suites': {
    point: [-0.056899, -78.77005],
    source: 'https://hotels-ecuador.com/mindo/royal-river-suites-spa-aparthotel',
  },
  'toucan-platinum-suites': {
    point: [-0.053669, -78.772798],
    source: 'https://mindo.info/en/accommodation/toucan-platinum-suites-aparthotel',
  },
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
