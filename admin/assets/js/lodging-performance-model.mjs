export const lodgingPartners = [
  { id: 'cabanas-armonia', locationId: 'PP-009', name: 'Cabañas Armonía', lodgingId: 'cabanas-armonia' },
  { id: 'sachatamia-lodge', locationId: 'PP-039', name: 'Sachatamia Lodge', lodgingId: 'sachatamia' },
  { id: 'bellavista-cloud-forest', locationId: 'PP-057', name: 'Bellavista Cloud Forest', lodgingId: 'bellavista-cloud-forest' },
  { id: 'toucan-platinum-suites', locationId: 'PP-055', name: 'Toucan Platinum Suites', lodgingId: 'toucan-platinum-suites' },
  { id: 'royal-river-suites', locationId: 'PP-050', name: 'Royal River Suites & Spa', lodgingId: 'royal-river-suites' },
  { id: 'casa-de-vista-alta', locationId: 'PP-034', name: 'Casa de Vista Alta', lodgingId: 'casa-de-vista-alta' },
  { id: 'mindo-glambird', locationId: 'PP-023', name: 'Mindo Glambird', lodgingId: 'mindo-glambird' },
  { id: 'mindoloft', locationId: 'PP-078', name: 'Mindoloft', lodgingId: 'mindoloft' },
  { id: 'reserva-roca-mia', locationId: 'PP-037', name: 'Reserva Roca Mía', lodgingId: 'roca-mia' },
  { id: 'las-terrazas-de-dana', locationId: 'PP-007', name: 'Las Terrazas de Dana' },
  { id: 'terrabambu-lodge', locationId: 'PP-010', name: 'Terrabambú Lodge', lodgingId: 'terrabambu' },
  { id: 'la-casa-de-cecilia', locationId: 'PP-015', name: 'La Casa de Cecilia' },
  { id: 'secret-garden-quito', locationId: 'PP-016', name: 'The Secret Garden Hostel Quito' },
  { id: 'el-septimo-paraiso', locationId: 'PP-072', name: 'El Séptimo Paraíso', lodgingId: 'el-septimo-paraiso' },
  { id: 'mindo-eco', locationId: 'PP-070', name: 'Mindo Eco', lodgingId: 'mindo-eco' },
];

export const partnerLocations = new Map([
  ...lodgingPartners.map(partner => [partner.id, partner.locationId]),
  ['mindo-chocolate-makers', 'PP-025'],
  ['mindo-green', 'PP-071'],
]);

export const performanceColumns = [
  ['views', 'Profile views'],
  ['bookingClicks', 'Booking clicks'],
  ['assistedInquiries', 'Assisted tour inquiries'],
  ['confirmedStays', 'Confirmed stays'],
];

function csvCell(value) {
  const cell = String(value ?? '');
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? "'" + cell : cell;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function partnerPerformanceCsv(period, row) {
  const metricData = performanceColumns.map(([key]) => row[key] ?? 'Unavailable');
  return '\ufeff' + [
    ['Property', 'Month', 'From', 'Through', ...performanceColumns.map(([, title]) => title)],
    [row.name, period.month, period.start, period.end, ...metricData],
  ].map(values => values.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export const lodgingBrands = new Map([
  ['MBW', 'Mindo Bird Watching'],
  ['MT', 'Mindo Tours'],
]);

export function monthlyBookingsCsv({ brand, period, rows, total }) {
  const context = [lodgingBrands.get(brand), period.month, period.start, period.end];
  return '\ufeff' + [
    ['Brand', 'Month', 'From', 'Through', 'Property', 'Confirmed stays'],
    ...rows.map(row => [...context, row.name, row.confirmedStays]),
    [...context, 'Total confirmed stays', total],
  ].map(values => values.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export const lodgingProof = [
  'Supplier confirmation email',
  'Supplier confirmation message',
  'Confirmed itinerary or CRM record',
  'Other written booking confirmation',
];
