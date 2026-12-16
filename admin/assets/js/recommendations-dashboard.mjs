/* MBW Admin Recommendations Dashboard */
import { partnerLocations } from "./lodging-performance-model.mjs";
import { mountLodgingPerformance } from "./lodging-performance.mjs?v=confirmed-stays-1";
(function () {
  "use strict";

  document.documentElement.dataset.recommendationsBuild = "2026.12.16.2";

  var STORAGE_KEY = "mbw-recommendations-dashboard-v1";
  var CATEGORY_LABELS = {
    accommodations: "Accommodations",
    restaurants: "Restaurants",
    services: "Services & experiences"
  };

  var seedPartners = [
    {
      id: "cabanas-armonia",
      category: "accommodations",
      type: "Cabins",
      name: "Cabañas Armonía & Orchid Garden",
      area: "Mindo",
      status: "current",
      statusText: "Rates confirmed",
      regularPrice: "$42.00",
      ourPrice: "$25.00",
      savings: "Save 40%",
      pricingBasis: "Bungalow / single occupancy",
      rateValidTo: "December 31, 2027",
      contact: "Tatiana Oñate",
      phone: "+593 99 943 5098",
      email: "cabanasarmonia@hotmail.com",
      website: "https://www.mindocabanasarmonia.com/",
      mapUrl: "https://www.google.com/maps?q=-0.054828999233723,-78.776379970554",
      address: "Lluvia de Oro & Sixto Durán Ballén, Casa 2, Manzana 49, Mindo",
      image: "https://s3-cdn.hotellinksolutions.com/hls/data/10325/gallery/thumbs/sm_large__bbp0691_1749158760.jpg",
      imageAlt: "Cabañas Armonía and Orchid Garden in Mindo",
      recommendation: "yes",
      followUp: "2027-10-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-25",
      replyTaskId: "cabanas-armonia-2026-09-25",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Cabañas Armonía y Jardín de Orquídeas",
      replyDraft: "Estimada Tatiana,\n\nMuchas gracias por la información y por compartir las tarifas 2026–2027. Confirmamos que recibimos el documento y los detalles sobre el desayuno, el box breakfast para salidas tempranas y las amenidades de Cabañas Armonía.\n\nNos alegra poder considerar a Cabañas Armonía como alojamiento aliado para nuestros viajeros. Incorporaremos la información en nuestro directorio interno y nos comunicaremos directamente contigo cuando tengamos una solicitud de reserva.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "07:30–09:00; box breakfast available by advance request",
      amenities: ["Breakfast included", "Early box breakfast", "Free orchid garden", "Free parking", "Wi-Fi", "Hot-water shower", "Private bathrooms", "Hummingbird viewing", "Tourist information", "24-hour taxi support"],
      services: [
        { name: "Orchid garden tour", price: "$4 agency" },
        { name: "Canopy – 10 cables", price: "$16 agency" },
        { name: "Canopy – 3 cables", price: "$8 agency" },
        { name: "Extreme swing", price: "$7 agency" },
        { name: "Birdwatching tour", price: "$60 up to 3; +$20 each" },
        { name: "Additional breakfast", price: "$4" },
        { name: "Tourist menu", price: "$10" }
      ],
      roomRates: [
        { room: "Bungalow", single: "$25", double: "$38", triple: "$57", family: "$74" },
        { room: "Deluxe room", single: "$35", double: "$45", triple: "$67.50", family: "$80" },
        { room: "Jacuzzi suite", single: "$70", double: "$80", triple: "—", family: "—" },
        { room: "Glamping", single: "$80", double: "$120", triple: "$150", family: "$160" }
      ],
      guestSummary: "Cabañas Armonía is a family-run stay in central Mindo surrounded by an orchid garden. Breakfast, Wi-Fi, parking, private bathrooms, hot-water showers, and complimentary orchid-garden access are included. Early box breakfasts can be arranged in advance for birding departures.",
      note: "Direct partner response received September 25, 2026. Agency rates are confidential, exclude taxes, and are valid through December 31, 2027."
    },
    {
      id: "sachatamia-lodge",
      category: "accommodations",
      type: "Lodge",
      name: "Sachatamia Lodge",
      area: "Mindo",
      status: "current",
      statusText: "Rates current",
      regularPrice: "$60.79",
      ourPrice: "$53.40",
      savings: "Save 12%",
      pricingBasis: "Per person / night",
      rateValidTo: "2027",
      contact: "Andrea",
      phone: "",
      email: "info@sachatamia.com",
      website: "https://www.sachatamia.com/",
      recommendation: "pending",
      followUp: "2027-10-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-21",
      replyTaskId: "sachatamia-2026-09-21",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Sachatamia Lodge",
      replyDraft: "Estimada Andrea,\n\nMuchas gracias por su respuesta y por compartir los convenios 2026 y 2027. Confirmamos que recibimos ambos documentos, junto con la información del desayuno y la posibilidad de preparar box breakfast desde las 04:00 cuando se solicita la noche anterior.\n\nIncorporaremos estos datos en nuestro directorio interno de aliados y utilizaremos este correo para futuras solicitudes de reserva. Agradecemos mucho la disposición de Sachatamia Lodge para trabajar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "08:00–10:00; box breakfast from 04:00 by prior request",
      amenities: ["Breakfast included", "Box breakfast from 04:00", "Heated covered pool", "Whirlpool", "Meeting room", "Games and sports courts", "Wildlife observation", "Reserve walks"],
      note: "Agency pricing is confidential. Keep partner rates visible only to authorized admin users."
    },
    {
      id: "bellavista-cloud-forest",
      category: "accommodations",
      type: "Lodge",
      name: "Bellavista Cloud Forest",
      area: "Tandayapa Valley",
      status: "review",
      statusText: "Needs review",
      regularPrice: "$60.00",
      ourPrice: "$54.00",
      savings: "Save 10%",
      pricingBasis: "Confirm basis",
      rateValidTo: "Confirm tariff year",
      contact: "Rosa Rogel",
      phone: "+593 9 9416 5868",
      email: "info@bellavistacloudforest.com",
      website: "https://www.bellavistacloudforest.com/",
      recommendation: "pending",
      followUp: "2026-10-02",
      followUpDue: true,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-21",
      replyTaskId: "bellavista-2026-09-21",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Bellavista Cloud Forest Lodge",
      replyDraft: "Estimada Rosa,\n\nMuchas gracias por su respuesta y por enviarnos las tarifas de alojamiento, agencias y birding. Confirmamos que recibimos los archivos y ya estamos organizando la información para nuestro directorio interno.\n\nAntes de cerrar la revisión, ¿nos podría confirmar si las tablas que aparecen como 2026 dentro del archivo “Birding tours 2027” corresponden efectivamente a la temporada 2027?\n\nAgradecemos mucho la disposición de Bellavista Cloud Forest para colaborar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "Confirm schedule and early box breakfast",
      amenities: ["Private cloud-forest reserve", "Restaurant", "Guided hikes", "Birding", "Lodging", "Transfers", "Tour packages"],
      note: "The Birding Tours 2027 filename contains a 2026 tariff reference. Confirm the correct validity year before publishing."
    },
    {
      id: "toucan-platinum-suites",
      category: "accommodations",
      type: "Suites",
      name: "Toucan Platinum Suites",
      area: "Mindo",
      status: "review",
      statusText: "Validity missing",
      regularPrice: "—",
      ourPrice: "$70.00",
      savings: "Agency rate",
      pricingBasis: "Starting price / room",
      rateValidTo: "Not supplied",
      contact: "Maria Viteri",
      phone: "+593 98 265 0335",
      email: "toursecuadorexplorer@gmail.com",
      website: "https://www.lodgemindoecuador.com/",
      recommendation: "pending",
      followUp: "2026-10-05",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-25",
      replyTaskId: "maria-viteri-2026-09-25",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Toucan Platinum Suites",
      replyDraft: "Estimada María,\n\nMuchas gracias por su respuesta y por compartir las tarifas de Toucan Platinum Suites y Royal River Suites & Spa. Confirmamos que recibimos el documento y la información sobre el desayuno de 07:00 a 10:00, el desayuno para llevar y el servicio de restaurante.\n\nPara completar nuestro registro, ¿nos podría confirmar la fecha de vigencia de las tarifas y con cuánta anticipación debemos solicitar el desayuno para llevar antes de las 07:00?\n\nAgradecemos mucho su disposición para trabajar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "07:00–10:00; takeaway breakfast available",
      amenities: ["Breakfast included", "Takeaway breakfast", "Balconies", "Kitchens", "Jacuzzi rooms", "Pool", "Massage area", "Wi-Fi", "Satellite TV"],
      note: "Restaurant service is for breakfast only. No lunch or dinner. Confirm tariff validity dates."
    },
    {
      id: "royal-river-suites",
      category: "accommodations",
      type: "Suites",
      name: "Royal River Suites",
      area: "Mindo",
      status: "review",
      statusText: "Validity missing",
      regularPrice: "—",
      ourPrice: "$115.00",
      savings: "Agency rate",
      pricingBasis: "Starting price / room",
      rateValidTo: "Not supplied",
      contact: "Maria Viteri",
      phone: "+593 98 265 0335",
      email: "toursecuadorexplorer@gmail.com",
      website: "https://mindoroyalsuites.com/en/",
      recommendation: "pending",
      followUp: "2026-10-05",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-25",
      replyTaskId: "maria-viteri-2026-09-25",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Toucan Platinum Suites",
      replyDraft: "Estimada María,\n\nMuchas gracias por su respuesta y por compartir las tarifas de Toucan Platinum Suites y Royal River Suites & Spa. Confirmamos que recibimos el documento y la información sobre el desayuno de 07:00 a 10:00, el desayuno para llevar y el servicio de restaurante.\n\nPara completar nuestro registro, ¿nos podría confirmar la fecha de vigencia de las tarifas y con cuánta anticipación debemos solicitar el desayuno para llevar antes de las 07:00?\n\nAgradecemos mucho su disposición para trabajar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "07:00–10:00; takeaway breakfast available",
      amenities: ["Breakfast included", "Takeaway breakfast", "Jacuzzi suites", "Kitchen or kitchenette", "Balcony", "Pool", "Restaurant", "Gardens and river", "Hanging beds", "Massage room"],
      note: "Confirm tariff validity dates and final room-by-room inclusions before recommending."
    },
    {
      id: "casa-de-vista-alta",
      category: "accommodations",
      type: "Hotel",
      name: "Casa de Vista Alta",
      area: "Mindo",
      status: "current",
      statusText: "2026 rates current",
      regularPrice: "$80–$220",
      ourPrice: "$50–$120",
      savings: "Save up to 38%",
      pricingBasis: "Per room / night",
      rateValidTo: "December 31, 2026",
      contact: "Vicky",
      phone: "+593 99 972 2549",
      email: "reservas@casadevistaalta.com",
      website: "https://www.casadevistaalta.com/",
      documents: [
        { url: "/recommendations/files/casa-de-vista-alta-tarifas-2026.pdf", label: "Open 2026 agreement" }
      ],
      recommendation: "pending",
      followUp: "2026-12-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-10-01",
      replyTaskId: "casa-vista-alta-2026-09-25",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Casa de Vista Alta Hotel",
      replyDraft: "Estimada Vicky,\n\nMuchas gracias por enviarnos el convenio y las tarifas 2026. Confirmamos que recibimos la información de alojamiento, restaurante y recorridos de observación de aves.\n\nPara completar nuestro registro, ¿nos podría confirmar cuándo aplica cada uno de los valores 100/120 que aparecen como tarifa MBW doble para la Cabaña Privada?\n\nAgradecemos mucho la disposición de Casa de Vista Alta para trabajar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "Full breakfast included; schedule not supplied",
      amenities: ["8 rooms", "Full breakfast", "Private bathrooms", "Hot water", "Common-area Wi-Fi", "Hair dryer", "Jacuzzi or hydromassage in select rooms", "Restaurant", "Paid transfers", "Birdwatching tours"],
      offeringsLabel: "2026 rates and add-ons",
      offerings: [
        { name: "Carpinteros", price: "$50 single · $80 double", details: "Rack: $80 single · $105 double" },
        { name: "Tucanes", price: "$50 single · $80 double", details: "Rack: $85 single · $110 double" },
        { name: "Tángaras", price: "$50 single · $80 double", details: "Rack: $85 single · $110 double" },
        { name: "Canopy Confort", price: "$50 single · $80 double", details: "Rack: $80 single · $105 double" },
        { name: "Cabaña Privada", price: "$70 single · $100/120 double", details: "Rack: $200 single · $220 double · confirm the two-value MBW double rate" },
        { name: "Canopy House Suite", price: "$80 single · $110 double", details: "Rack: $115 single · $140 double" },
        { name: "Lemon House Suite", price: "$90 single · $120 double", details: "Rack: $125 single · $150 double" },
        { name: "Agency restaurant menu", price: "$25 / person", details: "Starter, main, dessert, and soft drink" },
        { name: "Half-day birdwatching", price: "$80", details: "1–4 people · +$20 each additional guest" },
        { name: "Full-day birdwatching", price: "$130", details: "1–4 people · +$30 each additional guest" }
      ],
      termsLabel: "Booking terms & guide benefit",
      terms: [
        "Agency rates are confidential, exclude 15% VAT, and are guaranteed when reserved at least 72 hours before arrival.",
        "Guide or tour leader receives 50% off food and 50% off rack lodging.",
        "Check-in is 14:00–23:00. Checkout is 05:00–12:00. Early check-in and late checkout through 18:00 cost half a night; after 18:00 costs a full night.",
        "Cancellations at least 7 days ahead have no charge; later cancellations are 100%. Group cancellations are free through 30 days, then 100%."
      ],
      sourceNotes: "The source lists the Cabaña Privada MBW double rate as “100/120” without explaining which condition selects each amount. Confirm before quoting.",
      note: "Signed agreement received October 1, 2026. Rates are valid through December 31, 2026."
    },
    {
      id: "mindo-glambird",
      category: "accommodations",
      type: "Glamping",
      name: "Mindo Glambird",
      area: "Mindo",
      status: "current",
      statusText: "2026–2027 rates current",
      regularPrice: "$70–$140",
      ourPrice: "$60–$120",
      savings: "Net B2B rates",
      pricingBasis: "Per room / night",
      rateValidTo: "December 31, 2027",
      contact: "Dayana Fernandez",
      phone: "+593 99 871 9842",
      email: "mindoriverglamping@gmail.com",
      website: "https://mindoglambird.com/",
      instagram: "https://www.instagram.com/mindoglambird/",
      documents: [
        { url: "/recommendations/files/mindo-glambird-b2b-2026-2027.pdf", label: "Open lodging tariff" },
        { url: "/recommendations/files/mindo-glambird-massages-2026-2027.pdf", label: "Open massage tariff" }
      ],
      recommendation: "pending",
      followUp: "2027-10-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-10-01",
      replyAcknowledged: true,
      breakfast: "Breakfast included",
      amenities: ["Breakfast included", "Heated pool", "Outdoor hydromassage", "River and nature access", "Wi-Fi", "Parking", "Massage services", "Birding and nature experiences"],
      offeringsLabel: "2026–2027 net B2B pricing",
      offerings: [
        { name: "Suite DLX Cristal Experience", price: "$100 net", details: "Rack $139 · 2 people" },
        { name: "Burbuja Glamping con Catamarán", price: "$99 net", details: "Rack $129 · 2 people" },
        { name: "Burbuja Glamping con Jacuzzi", price: "$99 net", details: "Rack $129 · 2 people" },
        { name: "Habitación Premium con Jacuzzi", price: "$100 net", details: "Rack $129 · 2 people" },
        { name: "Cabaña Familiar", price: "$120 net", details: "Rack $140 · 4 people" },
        { name: "Habitación Familiar", price: "$90 net", details: "Rack $105 · 3 people" },
        { name: "Matrimonial Frente al Río", price: "$65 net", details: "Rack $79 · 2 people" },
        { name: "Standard Matrimonial", price: "$60 net", details: "Rack $70 · 2 people" },
        { name: "Relaxing massage", price: "$39 PVP", details: "10% commission · $35.10 net to Glambird" },
        { name: "Bamboo massage", price: "$45 PVP", details: "10% commission · $40.50 net to Glambird" },
        { name: "Clay massage", price: "$48 PVP", details: "10% commission · $43.20 net to Glambird" },
        { name: "Fire or candle massage", price: "$69 PVP", details: "10% commission · $62.10 net to Glambird" }
      ],
      termsLabel: "Commercial conditions",
      terms: [
        "Lodging rates are confidential net rates supplied for Experience Ecuador / MBW and cannot be combined with promotions.",
        "Holiday, high-demand, and group dates are quoted separately. Extra guests, children, meals, and experiences follow current property policies.",
        "Massage commission is 10% on paid services sold through Experience Ecuador / MBW and confirmed by Mindo Glambird.",
        "Reservations and massages require availability and confirmation. Payment, cancellation, no-show, and release terms must be confirmed in the commercial agreement."
      ],
      note: "Dayana Fernandez supplied the lodging and massage B2B tariffs on October 1, 2026."
    },
    {
      id: "mindoloft",
      category: "accommodations",
      type: "Private loft",
      name: "Mindoloft",
      area: "Mindo",
      status: "current",
      statusText: "2026–2027 terms confirmed",
      regularPriceLabel: "Public rate",
      ourPriceLabel: "MBW commission",
      regularPrice: "$200",
      ourPrice: "10%",
      savings: "Commission incl. taxes",
      pricingBasis: "Entire loft / night / 2 guests",
      rateValidTo: "December 31, 2027",
      contact: "Carolina Vélez Díaz",
      phone: "+593 96 723 6376",
      email: "reservas@mindoloft.com",
      website: "https://www.airbnb.com/rooms/1617783728300750224?source_impression_id=p3_1795134845_P3LFZMLRt3YicffH",
      instagram: "https://www.instagram.com/mindoloft/",
      mapUrl: "https://maps.app.goo.gl/bo7MMTx36xdZZgoa6",
      address: "Cloud forest property approximately 3 km from Mindo town, in a key birdwatching and nature-tourism zone",
      image: "https://mindobirdwatching.com/recommendations/mindoloft/mindoloft_exterior_01.jpg",
      imageAlt: "Mindoloft private cloud forest loft near Mindo",
      recommendation: "yes",
      followUp: "2027-10-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-11-19",
      replyAcknowledged: true,
      breakfast: "Full vegetarian breakfast ingredients available for guest preparation at any hour",
      amenities: ["Entire private loft", "Up to 3 guests", "Queen bed", "Sofa bed", "Equipped kitchen", "Private outdoor jacuzzi", "Satellite internet", "Washer and dryer", "Parking", "Independent early access", "On-property birding"],
      offeringsLabel: "2026–2027 confirmed accommodation terms",
      offerings: [
        { name: "Private loft · 2 guests", price: "$200 public", details: "Per night · taxes included · 10% MBW commission" },
        { name: "Third guest", price: "$40", details: "Per night · part of commissionable accommodation booking" },
        { name: "Relaxing massage · 60 min", price: "$60 / person", details: "External provider · prepaid · noncommissionable" },
        { name: "Hot-stone massage · 60 min", price: "$65 / person", details: "External provider · prepaid · noncommissionable" },
        { name: "Quito transfer · up to 2", price: "$70 / vehicle", details: "One way · external provider · noncommissionable" },
        { name: "Airport transfer · up to 2", price: "$85 / vehicle", details: "One way · external provider · noncommissionable" },
        { name: "Quito or airport · 3 guests", price: "$100 / vehicle", details: "One way by van · external provider · noncommissionable" }
      ],
      termsLabel: "Booking, payment, and stay terms",
      terms: [
        "Mindo Bird Watching receives 10% commission on the total accommodation booking, including taxes. External massages, transfers, tours, and excursions are noncommissionable.",
        "Availability and confirmation by email; no provisional holds. Pay 50% at least 30 days before arrival and the balance 15 days before arrival. Bookings within 30 days require full payment.",
        "Cancellations more than 5 days before arrival receive a 70% refund. Within 5 days there are no cancellations or refunds. Date changes are subject to availability when requested at least 5 days before arrival. No-shows are nonrefundable.",
        "Minimum stay is 1 night. Check-in 15:00; checkout 11:00. Children 5+ only. No pets, smoking, or events. Quiet hours 22:00–08:00. Entry includes stairs."
      ],
      sourceNotes: "Use the referral identifier supplied by Carolina for the first booking, but confirm the spelling correction from ‘Birdwatchig tours’ to ‘Birdwatching Tours.’",
      guestSummary: "Mindoloft is a fully private 60 m² loft on a 2,000 m² cloud-forest property about 3 km from Mindo town, in one of the area's most important zones for birdwatching and nature tourism. It sleeps up to three guests and includes an equipped kitchen, vegetarian breakfast ingredients, outdoor jacuzzi, satellite internet, laundry, parking, and independent early access.",
      note: "Commercial terms, operating policies, bilingual media authorization, and image package confirmed by Carolina Vélez Díaz on November 19, 2026. Owner clarification about the birdwatching zone and transport to nearby nature reserves recorded November 20, 2026."
    },
    {
      id: "reserva-roca-mia",
      category: "accommodations",
      type: "Reserve / lodging",
      name: "Reserva Roca Mía",
      area: "Mindo",
      status: "review",
      statusText: "Direct rates received",
      regularPrice: "Not supplied",
      ourPrice: "$30–$45",
      savings: "Direct quote",
      pricingBasis: "Per person",
      rateValidTo: "Confirm validity",
      contact: "Juan",
      phone: "+593 98 309 8751",
      email: "",
      website: "https://rocamiamindo.com/en/",
      instagram: "https://www.instagram.com/rocamia.reserve/",
      recommendation: "pending",
      followUp: "2026-12-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-10-01",
      replyAcknowledged: true,
      breakfast: "Available at an additional, unconfirmed charge",
      amenities: ["Reserve access", "Andean cock-of-the-rock option", "Breakfast available"],
      offeringsLabel: "Direct quoted pricing",
      offerings: [
        { name: "Base option", price: "$30 / person", details: "Plus breakfast" },
        { name: "Cock-of-the-rock option", price: "$45 / person", details: "Plus breakfast and Andean cock-of-the-rock access" }
      ],
      sourceNotes: "Breakfast cost, whether it is included in either quoted amount, and rate validity were not supplied. Confirm all three before booking.",
      note: "Direct quote from Juan received October 1, 2026. WhatsApp: +593 98 309 8751."
    },
    {
      id: "las-terrazas-de-dana",
      category: "accommodations",
      type: "Lodge",
      name: "Las Terrazas de Dana Boutique Lodge & Spa",
      area: "Mindo",
      status: "review",
      statusText: "Contact verified",
      regularPrice: "—",
      ourPrice: "—",
      savings: "Request rates",
      pricingBasis: "Pending",
      rateValidTo: "Pending",
      contact: "David Brito",
      phone: "+593 93 956 5819",
      email: "",
      website: "https://www.lasterrazasdedana.com/",
      recommendation: "pending",
      followUp: "",
      followUpDue: false,
      owner: "",
      breakfast: "To confirm",
      note: "Public contact verified September 19, 2026. Request agency terms and a direct reservation contact."
    },
    {
      id: "terrabambu-lodge",
      category: "accommodations",
      type: "Lodge",
      name: "Terrabambú Lodge",
      area: "Mindo",
      status: "review",
      statusText: "Contact verified",
      regularPrice: "—",
      ourPrice: "—",
      savings: "Request rates",
      pricingBasis: "Pending",
      rateValidTo: "Pending",
      contact: "Reservations",
      phone: "+593 2 217 0252 / +593 9 992 45686",
      email: "reservas@terrabambu.com",
      website: "https://terrabambu.com/",
      recommendation: "pending",
      followUp: "",
      followUpDue: false,
      owner: "",
      breakfast: "To confirm",
      note: "Public contact verified September 19, 2026. Request agency pricing and conditions."
    },
    {
      id: "la-casa-de-cecilia",
      category: "accommodations",
      type: "Hostel",
      name: "La Casa de Cecilia",
      area: "Mindo",
      status: "review",
      statusText: "Contact verified",
      regularPrice: "—",
      ourPrice: "—",
      savings: "Request rates",
      pricingBasis: "Pending",
      rateValidTo: "Pending",
      contact: "Reservations",
      phone: "+593 2 217 0243 / +593 99 334 5393",
      email: "casadececiliamindo@gmail.com",
      website: "https://www.lacasadececilia.com/",
      recommendation: "pending",
      followUp: "",
      followUpDue: false,
      owner: "",
      breakfast: "To confirm",
      note: "Nine past pickups. Public contact verified September 19, 2026."
    },
    {
      id: "secret-garden-quito",
      category: "accommodations",
      type: "Hostel",
      name: "The Secret Garden Hostel Quito",
      area: "Quito",
      status: "review",
      statusText: "Contact verified",
      regularPrice: "—",
      ourPrice: "—",
      savings: "Request rates",
      pricingBasis: "Pending",
      rateValidTo: "Pending",
      contact: "Reservations",
      phone: "+593 99 357 2714 / +593 99 198 0027",
      email: "hola@secretgardenquito.com",
      website: "https://www.secretgardenquito.com/",
      recommendation: "pending",
      followUp: "",
      followUpDue: false,
      owner: "",
      breakfast: "To confirm",
      note: "Public contact verified September 19, 2026."
    },
    {
      id: "el-septimo-paraiso",
      category: "accommodations",
      type: "Lodge",
      name: "El Séptimo Paraíso",
      area: "Mindo",
      status: "current",
      statusText: "2026 rates current",
      regularPriceLabel: "Rack incl. tax",
      ourPriceLabel: "Agency benefit",
      regularPrice: "$123.75–$337.50",
      ourPrice: "15% commission",
      savings: "Breakfast included",
      pricingBasis: "Per room / night",
      rateValidTo: "December 31, 2026",
      contact: "Reservations",
      phone: "+593 99 368 4419",
      email: "info@septimoparaiso.com",
      website: "https://www.septimoparaiso.com/",
      instagram: "https://www.instagram.com/elseptimoparaiso/",
      documents: [
        { url: "/recommendations/files/el-septimo-paraiso-tarifas-2026.pdf", label: "Open 2026 agency tariff" },
        { url: "/recommendations/files/el-septimo-paraiso-menu-2026.pdf", label: "Open 2026 restaurant menu" }
      ],
      address: "2 km from the Y de Mindo, toward Mindo town, Mindo 170751, Ecuador",
      mapUrl: "https://www.google.com/maps/search/?api=1&query=El%20S%C3%A9ptimo%20Para%C3%ADso%20Mindo%20Ecuador",
      recommendation: "pending",
      followUp: "2027-01-05",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-10-08",
      replyTaskId: "septimo-paraiso-2026-10-08",
      replyAcknowledged: false,
      replySubject: "Tarifas 2026 y menú digital — El Séptimo Paraíso",
      replyDraft: "Buenas tardes,\n\nMuchas gracias por su mensaje y por compartirnos las tarifas 2026 y el menú digital de El Séptimo Paraíso. Tomamos nota de que al inicio de 2027 se realizarán los ajustes correspondientes para el nuevo año.\n\nRevisaremos la información para incorporarla a nuestro directorio interno de aliados y quedaremos atentos a la actualización de tarifas 2027. Agradecemos mucho su disposición para trabajar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "Included with room rates; confirm serving hours and early box-breakfast options",
      amenities: ["30 rooms", "Breakfast included", "Private bathrooms", "Spring-fed hot water", "Free Wi-Fi", "Free private parking", "Restaurant", "Spring-fed pool", "Covered heated pool", "Jacuzzi", "Solarium", "Laundry", "Gift shop", "24-hour reception", "Birdwatching", "Hiking trails", "No pets"],
      offeringsLabel: "2026 room, meal-plan, and restaurant rates",
      offerings: [
        { name: "Simple · 1 pax", price: "$123.75 incl. tax", details: "$99 base · breakfast included" },
        { name: "Matrimonial Mini · 2 pax", price: "$153.75 incl. tax", details: "$123 base · breakfast included" },
        { name: "Matrimonial · 2 pax", price: "$160 incl. tax", details: "$128 base · breakfast included" },
        { name: "Junior Suite · 2–3 pax", price: "$205–$211.25 incl. tax", details: "$164–$169 base · room-dependent" },
        { name: "Triple · 3 pax", price: "$223.75 incl. tax", details: "$179 base · room 22 is an exception at $160 incl. tax" },
        { name: "Doble Superior · 4 pax", price: "$250 incl. tax", details: "$200 base · breakfast included" },
        { name: "Family Suite · 4–5 pax", price: "$257.50 incl. tax", details: "$206 base · breakfast included" },
        { name: "Family Suite TV · 4 pax", price: "$262.50 incl. tax", details: "$210 base · breakfast included" },
        { name: "Master King TV · 2 pax", price: "$287.50 incl. tax", details: "$230 base · breakfast included" },
        { name: "Master Suite Family · 5 pax", price: "$301.25 incl. tax", details: "$241 base · breakfast included" },
        { name: "Xoco Suite cabin · 3 pax", price: "$337.50 incl. tax", details: "$270 base · breakfast included" },
        { name: "Additional bed", price: "$27 + tax", details: "$33.75 incl. listed 25% · breakfast included" },
        { name: "FAP · 3 meals", price: "$139 shared · $168 single", details: "Net per person/night incl. tax · superior $199 shared / $230 single" },
        { name: "MAP · 2 meals", price: "$120 shared · $150 single", details: "Net per person/night incl. tax · superior $166 shared / $204 single" },
        { name: "Guide or driver", price: "$59 incl. tax", details: "Per night on FAP or MAP · net, no commission" },
        { name: "Tourist breakfast", price: "$15 + tax", details: "$18.75 incl. listed 25% · net" },
        { name: "Tourist lunch or dinner", price: "$28 + tax", details: "$35 incl. listed 25% · net · extra drinks excluded" },
        { name: "Group menu · 10+", price: "$24.50 + tax", details: "Lunch or dinner · no drinks · guide and driver free" },
        { name: "Group menu · 1–7", price: "$27 + tax", details: "Lunch or dinner · no drinks · guide and driver 50%" },
        { name: "À la carte restaurant menu", price: "$1.20–$25 + tax", details: "Full 2026 menu attached · all listed prices add 25%" }
      ],
      termsLabel: "Commercial terms and inclusions",
      terms: [
        "Rack room rates include accommodation and breakfast. The table adds 15% tax and 10% service for a 25% total; the agency receives 15% commission.",
        "FAP and MAP prices are net agency packages per person/night and already include tax. FAP includes breakfast, lunch, and dinner; MAP includes breakfast plus lunch or dinner.",
        "Guide or driver pricing is $59 including tax per night on FAP or MAP, net without commission. An additional guide or tour leader pays 50% of the applicable rate.",
        "À la carte and tourist-menu prices add 25% taxes/service unless the line explicitly says tax is included.",
        "Rates are for 2026. The partner advised that revised 2027 prices will be issued at the start of the year."
      ],
      sourceNotes: "Confirm breakfast serving hours, whether an early box breakfast is available, and why room 22 has a lower triple rate than the other triple rooms before quoting that room. Request the updated 2027 tariff in early January.",
      guestSummary: "El Séptimo Paraíso is a 30-room cloud-forest lodge about 2 km before Mindo. Its 2026 room rates include breakfast and range from $123.75 to $337.50 including the listed taxes/service. The property has a restaurant, pools, jacuzzi, birdwatching, forest trails, free parking, and Wi-Fi.",
      note: "Direct partner response, 2026 agency tariff, and restaurant menu received October 8, 2026. Main lines: +593 99 368 4417, +593 99 368 4418, and +593 99 368 4420."
    },
    {
      id: "mindo-chocolate-makers",
      category: "services",
      type: "Experience",
      name: "Mindo Chocolate Makers",
      area: "Mindo",
      status: "current",
      statusText: "2026 rates current",
      regularPrice: "Not supplied",
      ourPrice: "$9–$33.73",
      savings: "Operator tariff",
      pricingBasis: "Per person / experience",
      rateValidTo: "2026",
      contact: "Edison",
      phone: "+593 98 626 3805",
      email: "ecuador@mindochocolate.com",
      website: "https://www.elquetzaldemindo.com/",
      instagram: "https://www.instagram.com/mindochocolate_ec/",
      documentUrl: "/recommendations/files/mindo-chocolate-makers-tarifas-2026.pdf",
      documentLabel: "Open 2026 tariff PDF",
      recommendation: "pending",
      followUp: "2026-10-05",
      followUpDue: true,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-09-28",
      replyTaskId: "mindo-chocolate-2026-09-25",
      replyAcknowledged: true,
      replySubject: "Colaboración local: Mindo Bird Watching + Mindo Chocolate Makers",
      replyDraft: "Estimados amigos de Mindo Chocolate Makers,\n\nMuchas gracias por su respuesta y por aclararnos que trabajan como experiencia y no como alojamiento. Nos interesa mucho poder recomendar a nuestros viajeros sus experiencias de chocolate, cacao y café.\n\nPara completar nuestro registro, ¿nos podrían compartir las tarifas para operadores o aliados locales, la duración y horarios de cada experiencia, las condiciones de reserva y cualquier material o fotografía autorizada para promoción?\n\nQuedamos atentos y agradecemos mucho su interés en colaborar con Mindo Bird Watching.\n\nSaludos cordiales,\nJuan\nMindo Bird Watching",
      breakfast: "Café and restaurant available; restaurant reservations require at least 4 people",
      amenities: ["Chocolate tour", "Cacao legend tour", "Coffee tour", "Ethnobotanical tour", "Make-your-own chocolate bar", "Café", "Restaurant"],
      offerings: [
        { name: "Mindo Chocolate Tour", price: "$9.00", details: "Daily 09:30–17:00 · about every 30 min · 1 hr · 1–15 people" },
        { name: "Make Your Own Chocolate Bar", price: "$30.00", details: "Mon–Fri 17:00–18:30; weekends 08:00–19:00 · 1 hr · 1–5 people · reserve 2 hr ahead" },
        { name: "Legend Tour", price: "$15.00", details: "Daily 18:00–19:30 · 1.5 hr · 2–15 people · minimum 3 participants · reserve 2 hr ahead" },
        { name: "Coffee Tour", price: "$9.00", details: "Daily 09:30–17:00 · about every 30 min · 1 hr · 1–15 people" },
        { name: "Ethnobotanical Tour", price: "$12.00", details: "Daily 09:30–17:00 · about every 30 min · 1 hr · 1–15 people" },
        { name: "Chocolate Tour + Lunch", price: "$17.00", details: "$9 tour + $8 basic lunch" },
        { name: "Combo 1", price: "$23.38", details: "$9 tour + $14.38 basic menu" },
        { name: "Combo 2", price: "$27.98", details: "$9 tour + $18.98 two-course menu" },
        { name: "Premium Combo", price: "$33.73", details: "$9 tour + $24.73 premium menu" }
      ],
      terms: [
        "Operator rates apply only to registered travel agencies and independent guides; taxes are included.",
        "General terms request booking at least 72 hours ahead, subject to availability. Confirmation requires a 50% deposit and proof of payment; the remaining 50% is due on the service date.",
        "Registered national guides receive 20% off products with credentials. From 4 passengers, the guide's lunch is complimentary; from 12 passengers, lunch is complimentary for the guide and driver. Both receive a complimentary light drink during the tour.",
        "Cancellations under 24 hours do not receive a deposit refund. Cancellations more than 24 hours ahead may be rescheduled without penalty, subject to availability. Documented exceptional events may receive a full deposit refund."
      ],
      sourceNotes: "Verify two conflicts before confirming a guest: the general terms require 72 hours' notice while two experiences state a 2-hour minimum; the 72-hour cancellation clause says 20% of the deposit is refunded while 10% is retained, which does not reconcile.",
      note: "Tariff supplied directly by Edison on September 28, 2026. Public Ecuador email and WhatsApp were verified on the official contact page."
    },
    {
      id: "mindo-green",
      category: "services",
      type: "Activity operator",
      name: "Mindo Green",
      area: "Mindo",
      status: "current",
      statusText: "Net rates current",
      regularPriceLabel: "Provider cost",
      ourPriceLabel: "Guest price",
      regularPrice: "$5–$45",
      ourPrice: "$10–$80",
      savings: "Margin $2.50–$35",
      pricingBasis: "Per person; quad per vehicle",
      rateValidTo: "Review January 1, 2027",
      contact: "Miriam Narváez",
      phone: "+593 99 914 1274",
      email: "mindogreen@gmail.com; info@mindogreen.com",
      website: "https://www.mindogreen.com/",
      documents: [
        { url: "/recommendations/files/mindo-green-activity-catalog.pdf", label: "Open activity catalog" }
      ],
      recommendation: "yes",
      followUp: "2027-01-01",
      followUpDue: false,
      owner: "Juan",
      verifiedResponse: true,
      responseVerifiedAt: "2026-10-01",
      replyAcknowledged: true,
      breakfast: "Not applicable",
      amenities: ["Waterfalls and tarabita", "Canopy", "Tubing", "Butterfly garden", "Hummingbirds", "Chocolate tour", "Canyoning", "Coffee tour", "Quad tour", "Paintball", "Cycle-canopy", "Forest walk and swing", "Night walk", "Frog concert", "Birdwatching"],
      offeringsLabel: "Provider cost → MBW guest price",
      offerings: [
        { name: "Tarabita & Waterfalls", price: "$15 adult / $8 child → $20 guest", details: "MBW013 · minimum 2 · internal Mindo transport included · adult gross margin 25%" },
        { name: "Canopy — 10 cables", price: "$18.50 national / $25 foreign → $35 guest", details: "MBW014 · about 1.5 hours · gross margin 47.1% national / 28.6% foreign" },
        { name: "Mindo River Tubing", price: "$7 → $10 guest", details: "ACT-TUBING-01 · minimum 4 · internal Mindo transport included · gross margin 30%" },
        { name: "Butterfly Garden", price: "$8.50 adult / $5 child → $15 guest", details: "MBW015 · about 1 hour · adult gross margin 43.3%" },
        { name: "Hummingbird Observation", price: "$10 adult / $5 child → price pending", details: "Minimum 4 · internal Mindo transport included · no exact MBW guest product found" },
        { name: "Chocolate Tour", price: "$10 adult / $8 child → $15 guest", details: "MBW011 · about 1.5 hours · adult gross margin 33.3%" },
        { name: "Canyoning", price: "$15 → $25 guest", details: "ACT013 · minimum 2 · equipment and internal Mindo transport included · gross margin 40%" },
        { name: "Coffee Tour", price: "$10 adult / $8 child → $15 guest", details: "MBW012 · minimum 2 · about 1.5 hours · adult gross margin 33.3%" },
        { name: "Quad Tour", price: "$20 / quad → $30 guest", details: "ACT004 · up to 2 riders · driver's license required · gross margin 33.3%" },
        { name: "Paintball", price: "$13 → $20 guest", details: "ACT015 · minimum 4 · 100 rounds and internal Mindo transport included · gross margin 35%" },
        { name: "Cycle-Canopy", price: "$15 → $20 guest", details: "ACT019 · minimum 2 · internal Mindo transport included · gross margin 25%" },
        { name: "Forest Walk, Photo Spots & Double Swing", price: "$15 → $25 guest", details: "ACT018 · minimum 2 · internal Mindo transport included · gross margin 40%" },
        { name: "Night Walk", price: "$20 → $30 guest", details: "MBW016 · minimum 2 · 19:00 · about 2 hours · transport included · gross margin 33.3%" },
        { name: "Frog Concert", price: "$7.50 → $10 guest", details: "ACT010 · minimum 2 · reservation required · transport excluded · gross margin 25%" },
        { name: "Birdwatching Tour", price: "$45 → $80 guest", details: "MBW010 · minimum 2 · 06:00–10:00 · bilingual guide, telescope and binoculars · gross margin 43.8%" }
      ],
      termsLabel: "Operating terms",
      terms: [
        "Use the quoted catalog amount as MBW's provider cost. Do not add VAT to the cost or guest price.",
        "A 50% deposit confirms the booking; the remaining balance is due before the service starts.",
        "Activities start at the Mindo Green office. Internal Mindo transportation is included only when the activity explicitly says so; transport from other locations is charged to the guest.",
        "Minimum group sizes are shown per activity. Mindo Green may provide a custom quote for larger groups."
      ],
      sourceNotes: "Set an MBW guest price for Hummingbird Observation before quoting it. The product catalog has no exact matching sell product.",
      note: "Main provider for MBW activities. Net catalog and MBW guest prices reconciled October 1, 2026; no VAT added."
    }
  ];

  var guestEstimateSnapshot = {
    "cabanas-armonia": { estimated_guest_count: 8, estimated_stay_count: 4, last_guest_date: "2026-07-12" },
    "sachatamia-lodge": { estimated_guest_count: 2, estimated_stay_count: 2, last_guest_date: "2026-08-24" },
    "bellavista-cloud-forest": { estimated_guest_count: 1, estimated_stay_count: 1, last_guest_date: "2026-08-31" },
    "toucan-platinum-suites": { estimated_guest_count: 1, estimated_stay_count: 1, last_guest_date: "2026-08-26" },
    "royal-river-suites": { estimated_guest_count: 2, estimated_stay_count: 1, last_guest_date: "2026-08-06" },
    "casa-de-vista-alta": { estimated_guest_count: 6, estimated_stay_count: 3, last_guest_date: "2026-09-15" },
    "las-terrazas-de-dana": { estimated_guest_count: 7, estimated_stay_count: 3, last_guest_date: "2026-09-01" },
    "terrabambu-lodge": { estimated_guest_count: 19, estimated_stay_count: 7, last_guest_date: "2026-09-24" },
    "la-casa-de-cecilia": { estimated_guest_count: 6, estimated_stay_count: 6, last_guest_date: "2026-09-18" },
    "secret-garden-quito": { estimated_guest_count: 1, estimated_stay_count: 1, last_guest_date: "2026-05-01" }
  };

  var elements = {
    cards: document.getElementById("recommendationsCards"),
    detail: document.getElementById("recommendationsDetail"),
    empty: document.getElementById("recommendationsEmpty"),
    search: document.getElementById("recommendationsSearch"),
    type: document.getElementById("recommendationsType"),
    decision: document.getElementById("recommendationsDecision"),
    signal: document.getElementById("recommendationsSignal"),
    title: document.getElementById("recommendationsSectionTitle"),
    count: document.getElementById("recommendationsResultCount"),
    dataStatus: document.getElementById("recommendationsDataStatus"),
    dataMessage: document.getElementById("recommendationsDataMessage"),
    toast: document.getElementById("recommendationsToast"),
    dialog: document.getElementById("addRecommendationDialog"),
    form: document.getElementById("addRecommendationForm")
  };

  var state = loadState();
  var partners = seedPartners.map(function (partner) {
    var merged = Object.assign({ preferred: false, estimateStatus: "loading", estimatedGuests: 0, estimatedStays: 0, lastGuestDate: "" }, partner, state.updates[partner.id] || {});
    merged.preferred = null;
    return merged;
  }).concat((state.customPartners || []).map(function (partner) {
    return Object.assign({ estimateStatus: "not-matched", estimatedGuests: 0, estimatedStays: 0, lastGuestDate: "" }, partner, { preferred: null });
  }));
  var activeCategory = "accommodations";
  var selectedId = partners.find(function (partner) { return partner.category === activeCategory; }).id;
  var currentView = "cards";
  var expandedPartnerId = "";
  var toastTimer;
  var preferredSelections = {};
  var preferredPending = new Set();
  var preferredRefreshing = false;
  var performance = mountLodgingPerformance({
    showToast: showToast,
    onPreferred: function (shared, pending, refreshing) {
      var changed = partners.some(function (partner) { return Boolean(partner.preferred) !== Boolean(shared[partner.id]); });
      preferredSelections = shared;
      preferredPending = pending;
      preferredRefreshing = refreshing;
      partners.forEach(function (partner) { partner.preferred = shared[partner.id] ?? null; });
      updateMetrics();
      if (changed && elements.signal.value === "preferred") {
        renderCards();
        return;
      }
      document.querySelectorAll("[data-preferred-slot]").forEach(function (slot) {
        var partner = partners.find(function (item) { return item.id === slot.dataset.preferredSlot; });
        if (partner) updatePreferredButton(slot.querySelector("button"), partner);
      });
    }
  });

  function loadState() {
    try {
      var parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        updates: parsed.updates && typeof parsed.updates === "object" ? parsed.updates : {},
        customPartners: Array.isArray(parsed.customPartners) ? parsed.customPartners : []
      };
    } catch (error) {
      return { updates: {}, customPartners: [] };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      showToast("This browser could not save the change");
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[character];
    });
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      elements.toast.classList.remove("is-visible");
    }, 1900);
  }

  function storePartnerUpdate(partner) {
    if (partner.custom) {
      state.customPartners = partners.filter(function (item) { return item.custom; });
    } else {
      state.updates[partner.id] = {
        recommendation: partner.recommendation,
        followUp: partner.followUp,
        followUpDue: partner.followUpDue,
        owner: partner.owner,
        note: partner.note,
        replyAcknowledged: Boolean(partner.replyAcknowledged)
      };
    }
    saveState();
  }

  function categoryPartners(category) {
    return partners.filter(function (partner) { return partner.category === category; });
  }

  function recommendationLabel(value) {
    if (value === "yes") return "Recommended";
    if (value === "no") return "Not recommended";
    return "Pending decision";
  }

  function breakfastSignal(partner) {
    var value = String(partner.breakfast || "").toLowerCase();
    if (/takeaway|box breakfast (from|available)|boxed breakfast/.test(value)) return "available";
    if (/confirm.*(box|takeaway)|box breakfast.*confirm/.test(value)) return "confirm";
    return "none";
  }

  function friendlyDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return "Not available";
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(value + "T00:00:00Z"));
  }

  function guestSignal(partner) {
    if (partner.estimateStatus === "loading") return '<span class="recommendationSignal recommendationSignal--pending">Loading guest estimate</span>';
    if (partner.estimateStatus !== "ready" && partner.estimateStatus !== "snapshot") return '<span class="recommendationSignal recommendationSignal--pending">Guest estimate unavailable</span>';
    var guests = Math.max(0, Number(partner.estimatedGuests) || 0);
    if (!guests) return '<span class="recommendationSignal recommendationSignal--guests">No matched MBW stays</span>';
    return '<span class="recommendationSignal recommendationSignal--guests" title="Unofficial estimate from completed tours and matched invoice pickup locations"><strong>~' + guests + '</strong> guest' + (guests === 1 ? '' : 's') + '</span>';
  }

  function hasGuestEstimate(partner) {
    return (partner.estimateStatus === "ready" || partner.estimateStatus === "snapshot") && Number(partner.estimatedGuests) > 0;
  }

  function preferredMarkup(partner, detail) {
    var verified = partner.verifiedResponse
      ? '<span class="recommendationVerified' + (detail ? ' recommendationVerified--detail' : '') + '" title="The partner responded directly and these details were verified">★ <span>Verified response</span></span>'
      : '';
    if (!partnerLocations.has(partner.id)) return verified;
    var attribute = detail ? "data-detail-preferred" : "data-preferred";
    var active = partner.preferred === true;
    var enabled = typeof partner.preferred === "boolean" && !preferredRefreshing && !preferredPending.has(partner.id);
    var label = active ? "★ Preferred" : "☆ Prefer";
    return verified + '<span data-preferred-slot="' + escapeHtml(partner.id) + '"><button class="' +
      (detail ? 'recommendationsDetailPreferred' : 'recommendationPreferred') + '" type="button" ' + attribute +
      ' aria-label="Preferred status for ' + escapeHtml(partner.name) + '" aria-pressed="' + active + '"' +
      (enabled ? '' : ' disabled') + '>' + label + '</button></span>';
  }

  function updatePreferredButton(button, partner) {
    if (!button) return;
    var active = partner.preferred === true;
    button.setAttribute("aria-pressed", String(active));
    button.textContent = active ? "★ Preferred" : "☆ Prefer";
    button.disabled = typeof partner.preferred !== "boolean" || preferredRefreshing || preferredPending.has(partner.id);
  }

  function amenitiesMarkup(partner) {
    if (!Array.isArray(partner.amenities) || !partner.amenities.length) return "";
    var serviceRows = (partner.services || []).map(function (service) {
      return '<div class="recommendationsServiceRow"><span>' + escapeHtml(service.name) + '</span><strong>' + escapeHtml(service.price) + '</strong></div>';
    }).join("");
    var rateRows = (partner.roomRates || []).map(function (rate) {
      return '<tr><th scope="row">' + escapeHtml(rate.room) + '</th><td>' + escapeHtml(rate.single) + '</td><td>' + escapeHtml(rate.double) + '</td><td>' + escapeHtml(rate.triple) + '</td><td>' + escapeHtml(rate.family) + '</td></tr>';
    }).join("");
    return '<section class="recommendationsEnrichment"' + (expandedPartnerId === partner.id ? '' : ' hidden') + '>' +
      '<h3>Amenities &amp; services</h3>' +
      '<div class="recommendationsAmenityList">' + partner.amenities.map(function (amenity) { return '<span>' + escapeHtml(amenity) + '</span>'; }).join("") + '</div>' +
      (serviceRows ? '<h3>Services &amp; experiences</h3><div class="recommendationsServiceList">' + serviceRows + '</div>' : '') +
      (rateRows ? '<h3>Internal agency room rates</h3><div class="recommendationsRateWrap"><table class="recommendationsRateTable"><thead><tr><th>Room</th><th>Single</th><th>Double</th><th>Triple</th><th>Family</th></tr></thead><tbody>' + rateRows + '</tbody></table></div><p class="recommendationsConfidential">Internal only. Rates exclude taxes and must not be included in guest-ready copy.</p>' : '') +
    '</section>';
  }

  function guestSummaryText(partner) {
    var lines = [partner.name, partner.guestSummary || ""];
    if (partner.address) lines.push("Location: " + partner.address);
    if (partner.mapUrl) lines.push("Google Maps: " + partner.mapUrl);
    if (partner.website) lines.push("Website: " + partner.website);
    return lines.filter(Boolean).join("\n\n");
  }

  function replyNeeded(partner) {
    return Boolean(partner.verifiedResponse && partner.replyDraft && !partner.replyAcknowledged);
  }

  function replyConversationCount() {
    var tasks = {};
    partners.filter(replyNeeded).forEach(function (partner) {
      tasks[partner.replyTaskId || partner.id] = true;
    });
    return Object.keys(tasks).length;
  }

  function gmailReplyUrl(partner) {
    return "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent('subject:"' + partner.replySubject + '"');
  }

  function replyPanelMarkup(partner) {
    if (!partner.verifiedResponse || !partner.replyDraft) return "";
    var status = partner.replyAcknowledged ? "Reply marked sent" : "Reply needed";
    return '<section class="recommendationsReplyPanel' + (partner.replyAcknowledged ? ' is-complete' : '') + '">' +
      '<div class="recommendationsReplyHeader"><div><span>Partner response</span><h3>' + status + '</h3></div><span class="recommendationsReplyStatus">' + (partner.replyAcknowledged ? 'Acknowledged' : 'Action needed') + '</span></div>' +
      '<p>Review the Spanish acknowledgment, copy it, then open the existing Gmail conversation. Sending remains a deliberate final step.</p>' +
      '<div class="recommendationsReplyActions"><button type="button" data-copy-reply>Copy reply draft</button><a href="' + escapeHtml(gmailReplyUrl(partner)) + '" target="_blank" rel="noopener noreferrer">Open Gmail thread ↗</a><button type="button" data-mark-replied>' + (partner.replyAcknowledged ? 'Mark reply needed' : 'Mark replied') + '</button></div>' +
      '<details><summary>Preview reply</summary><pre>' + escapeHtml(partner.replyDraft) + '</pre></details>' +
    '</section>';
  }

  function isFollowUpDue(dateValue) {
    if (!dateValue) return false;
    var followUpDate = new Date(dateValue + "T12:00:00");
    var cutoff = new Date();
    cutoff.setHours(23, 59, 59, 999);
    cutoff.setDate(cutoff.getDate() + 7);
    return followUpDate <= cutoff;
  }

  function updateMetrics() {
    document.getElementById("metricPartners").textContent = partners.length;
    document.getElementById("metricRecommended").textContent = partners.filter(function (partner) { return partner.recommendation === "yes"; }).length;
    document.getElementById("metricPending").textContent = partners.filter(function (partner) { return partner.recommendation === "pending"; }).length;
    document.getElementById("metricDue").textContent = partners.filter(function (partner) { return partner.followUpDue; }).length;
    document.getElementById("metricPreferred").textContent = Object.keys(preferredSelections).length ? Object.values(preferredSelections).filter(Boolean).length : "—";
    document.getElementById("metricReplies").textContent = replyConversationCount();
    document.querySelectorAll("[data-category-count]").forEach(function (element) {
      element.textContent = categoryPartners(element.dataset.categoryCount).length;
    });
  }

  function updateTypeOptions() {
    var previous = elements.type.value;
    var types = categoryPartners(activeCategory).map(function (partner) { return partner.type; }).filter(function (value, index, list) {
      return list.indexOf(value) === index;
    }).sort();
    elements.type.innerHTML = '<option value="all">All subtypes</option>' + types.map(function (type) {
      return '<option value="' + escapeHtml(type) + '">' + escapeHtml(type) + '</option>';
    }).join("");
    elements.type.value = types.indexOf(previous) >= 0 ? previous : "all";
  }

  function filteredPartners() {
    var query = elements.search.value.trim().toLowerCase();
    return partners.filter(function (partner) {
      var searchable = [partner.name, partner.type, partner.area, partner.contact, partner.email, partner.phone].join(" ").toLowerCase();
      return partner.category === activeCategory &&
        (!query || searchable.indexOf(query) >= 0) &&
        (elements.type.value === "all" || partner.type === elements.type.value) &&
        (elements.decision.value === "all" || partner.recommendation === elements.decision.value) &&
        (elements.signal.value === "all" ||
          (elements.signal.value === "preferred" && partner.preferred) ||
          (elements.signal.value === "boxed_breakfast" && breakfastSignal(partner) === "available") ||
          (elements.signal.value === "verified_response" && partner.verifiedResponse) ||
          (elements.signal.value === "reply_needed" && replyNeeded(partner)) ||
          (elements.signal.value === "guest_history" && hasGuestEstimate(partner)));
    });
  }

  function cardMarkup(partner) {
    var hasEmail = Boolean(partner.email);
    var hasPhone = Boolean(partner.phone);
    var breakfast = breakfastSignal(partner);
    return '' +
      '<article class="recommendationCard' + (partner.id === selectedId ? ' is-selected' : '') + '" data-partner-id="' + escapeHtml(partner.id) + '">' +
        '<div class="recommendationCardTop">' +
          '<div><div class="recommendationType">' + escapeHtml(partner.type) + '</div><h3>' + escapeHtml(partner.name) + '</h3><div class="recommendationLocation">⌖ ' + escapeHtml(partner.area || "Area pending") + '</div></div>' +
          '<div class="recommendationCardStatus">' + preferredMarkup(partner, false) + '<span class="recommendationBadge recommendationBadge--' + escapeHtml(partner.status) + '">' + escapeHtml(partner.statusText) + '</span></div>' +
        '</div>' +
        '<div class="recommendationSignals">' +
          (breakfast === 'available' ? '<span class="recommendationSignal recommendationSignal--breakfast">🥡 Box breakfast</span>' : breakfast === 'confirm' ? '<span class="recommendationSignal">? Confirm box breakfast</span>' : '') +
          (replyNeeded(partner) ? '<span class="recommendationSignal recommendationSignal--reply">Reply needed</span>' : partner.verifiedResponse && partner.replyAcknowledged ? '<span class="recommendationSignal recommendationSignal--replied">Replied</span>' : '') +
          (partner.category === 'accommodations' ? guestSignal(partner) : '') +
        '</div>' +
        '<div class="recommendationPricing">' +
          '<div><span>' + escapeHtml(partner.regularPriceLabel || "Regular price") + '</span><strong>' + escapeHtml(partner.regularPrice) + '</strong></div>' +
          '<div><span>' + escapeHtml(partner.ourPriceLabel || "Our price") + '</span><strong>' + escapeHtml(partner.ourPrice) + '</strong></div>' +
          '<div class="recommendationSavings">' + escapeHtml(partner.savings) + '</div>' +
        '</div>' +
        '<div class="recommendationContact">' +
          '<div><small>Direct contact</small><strong>' + escapeHtml(partner.contact || "Add contact") + '</strong></div>' +
          '<div class="recommendationCopyActions">' +
            '<button class="recommendationCopyButton" type="button" data-copy="email"' + (hasEmail ? '' : ' disabled') + '>Copy email</button>' +
            '<button class="recommendationCopyButton" type="button" data-copy="phone"' + (hasPhone ? '' : ' disabled') + '>Copy WhatsApp</button>' +
          '</div>' +
        '</div>' +
        '<div class="recommendationDecision"><span>Recommend?</span>' +
          ['yes', 'no', 'pending'].map(function (decision) {
            return '<button class="recommendationDecisionButton" type="button" data-decision="' + decision + '" aria-pressed="' + (partner.recommendation === decision) + '">' + (decision === 'yes' ? 'Yes' : decision === 'no' ? 'No' : 'Pending') + '</button>';
          }).join("") +
        '</div>' +
        '<div class="recommendationCardBottom">' +
          '<div class="recommendationFollowUp' + (partner.followUpDue ? ' is-due' : '') + '">Next follow-up<strong>' + escapeHtml(partner.followUp || "Not scheduled") + '</strong></div>' +
          '<button class="recommendationDetailButton" type="button" data-view-detail="' + escapeHtml(partner.id) + '">Open profile →</button>' +
        '</div>' +
      '</article>';
  }

  function renderCards() {
    var filtered = filteredPartners();
    elements.cards.classList.toggle("is-list", currentView === "list");
    elements.cards.innerHTML = filtered.map(cardMarkup).join("");
    elements.cards.style.display = filtered.length ? "grid" : "none";
    elements.empty.style.display = filtered.length ? "none" : "block";
    elements.count.textContent = filtered.length + " partner" + (filtered.length === 1 ? "" : "s") + " shown";

    if (filtered.length && !filtered.some(function (partner) { return partner.id === selectedId; })) {
      selectedId = filtered[0].id;
    }
    renderDetail();
  }

  function renderDetail() {
    var partner = partners.find(function (item) { return item.id === selectedId; });
    if (!partner || partner.category !== activeCategory) {
      partner = categoryPartners(activeCategory)[0];
      selectedId = partner ? partner.id : "";
    }

    if (!partner) {
      elements.detail.style.display = "none";
      return;
    }

    var offeringsMarkup = Array.isArray(partner.offerings) && partner.offerings.length ? '' +
      '<div class="recommendationsDetailLabel">' + escapeHtml(partner.offeringsLabel || "Operator pricing") + '</div>' +
      '<div class="recommendationsOfferings">' + partner.offerings.map(function (offering) {
        return '<div class="recommendationsOffering"><div><strong>' + escapeHtml(offering.name) + '</strong><span>' + escapeHtml(offering.details || "") + '</span></div><b>' + escapeHtml(offering.price) + '</b></div>';
      }).join("") + '</div>' : '';
    var termsMarkup = Array.isArray(partner.terms) && partner.terms.length ? '' +
      '<div class="recommendationsDetailLabel">' + escapeHtml(partner.termsLabel || "Booking terms & guide benefits") + '</div>' +
      '<ul class="recommendationsTerms">' + partner.terms.map(function (term) {
        return '<li>' + escapeHtml(term) + '</li>';
      }).join("") + '</ul>' : '';
    var sourceNotesMarkup = partner.sourceNotes ? '' +
      '<div class="recommendationsDetailLabel">Needs clarification</div>' +
      '<div class="recommendationsNotice">' + escapeHtml(partner.sourceNotes) + '</div>' : '';
    var sourceDocuments = Array.isArray(partner.documents) ? partner.documents : (partner.documentUrl ? [{
      url: partner.documentUrl,
      label: partner.documentLabel || "Open source document"
    }] : []);
    var sourceDocumentLinks = sourceDocuments.map(function (document) {
      return '<a class="recommendationsDetailAction" href="' + escapeHtml(document.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(document.label || "Open source document") + ' ↗</a>';
    }).join("");

    elements.detail.style.display = "block";
    elements.detail.innerHTML = '' +
      (partner.image ? '<div class="recommendationsPartnerImage"><img src="' + escapeHtml(partner.image) + '" alt="' + escapeHtml(partner.imageAlt || partner.name) + '" loading="lazy" referrerpolicy="no-referrer" /><span>Official property photo</span></div>' : '') +
      '<div class="recommendationsDetailHeader">' +
        '<div class="recommendationsDetailHeaderTop"><div><div class="recommendationType">Selected partner profile</div><h2 tabindex="-1" id="selectedPartnerHeading">' + escapeHtml(partner.name) + '</h2></div>' + preferredMarkup(partner, true) + '</div>' +
        '<p>' + escapeHtml(partner.type) + ' · ' + escapeHtml(partner.area || "Area pending") + ' · ' + escapeHtml(recommendationLabel(partner.recommendation)) + '</p>' +
      '</div>' +
      '<div class="recommendationsDetailBody">' +
        '<div class="recommendationsDetailActions">' +
          '<button class="recommendationsDetailAction recommendationsDetailAction--primary" type="button" data-detail-copy="email"' + (partner.email ? '' : ' disabled') + '>Copy email</button>' +
          '<button class="recommendationsDetailAction" type="button" data-detail-copy="phone"' + (partner.phone ? '' : ' disabled') + '>Copy WhatsApp</button>' +
          (partner.website ? '<a class="recommendationsDetailAction" href="' + escapeHtml(partner.website) + '" target="_blank" rel="noopener noreferrer">Open website ↗</a>' : '') +
          (partner.instagram ? '<a class="recommendationsDetailAction" href="' + escapeHtml(partner.instagram) + '" target="_blank" rel="noopener noreferrer">Instagram ↗</a>' : '') +
          sourceDocumentLinks +
          (partner.mapUrl ? '<a class="recommendationsDetailAction" href="' + escapeHtml(partner.mapUrl) + '" target="_blank" rel="noopener noreferrer">Open map ↗</a>' : '') +
          (partner.mapUrl ? '<button class="recommendationsDetailAction" type="button" data-copy-map>Copy map link</button>' : '') +
          (partner.guestSummary ? '<button class="recommendationsDetailAction recommendationsDetailAction--share" type="button" data-copy-summary>Copy guest summary</button>' : '') +
          (partner.amenities ? '<button class="recommendationsDetailAction" type="button" data-toggle-enrichment>' + (expandedPartnerId === partner.id ? 'Hide amenities' : 'Amenities & services') + '</button>' : '') +
        '</div>' +
        '<div class="recommendationsDetailLabel">Partner details</div>' +
        '<div class="recommendationsFacts">' +
          '<div class="recommendationsFact"><span>Contact</span><strong>' + escapeHtml(partner.contact || "Pending") + '</strong></div>' +
          '<div class="recommendationsFact"><span>Email</span><strong>' + escapeHtml(partner.email || "Pending") + '</strong></div>' +
          '<div class="recommendationsFact"><span>WhatsApp / phone</span><strong>' + escapeHtml(partner.phone || "Pending") + '</strong></div>' +
          '<div class="recommendationsFact"><span>Pricing basis</span><strong>' + escapeHtml(partner.pricingBasis) + '</strong></div>' +
          '<div class="recommendationsFact"><span>Rate validity</span><strong>' + escapeHtml(partner.rateValidTo) + '</strong></div>' +
          (partner.address ? '<div class="recommendationsFact"><span>Address</span><strong>' + escapeHtml(partner.address) + '</strong></div>' : '') +
          '<div class="recommendationsFact"><span>Breakfast / service</span><strong>' + escapeHtml(partner.breakfast) + '</strong></div>' +
          '<div class="recommendationsFact"><span>Box breakfast</span><strong>' + (breakfastSignal(partner) === 'available' ? 'Available' : breakfastSignal(partner) === 'confirm' ? 'Needs confirmation' : 'Not recorded') + '</strong></div>' +
          '<div class="recommendationsFact"><span>Estimated MBW guests</span><strong>' + (hasGuestEstimate(partner) ? '~' + Math.max(0, Number(partner.estimatedGuests) || 0) : 'No matches') + '</strong></div>' +
          '<div class="recommendationsFact"><span>Estimated guest stays</span><strong>' + ((partner.estimateStatus === 'ready' || partner.estimateStatus === 'snapshot') ? Math.max(0, Number(partner.estimatedStays) || 0) : 'Unavailable') + '</strong></div>' +
          '<div class="recommendationsFact"><span>Last matched pickup</span><strong>' + ((partner.estimateStatus === 'ready' || partner.estimateStatus === 'snapshot') ? escapeHtml(friendlyDate(partner.lastGuestDate)) : 'Unavailable') + '</strong></div>' +
          (partner.verifiedResponse ? '<div class="recommendationsFact recommendationsFact--verified"><span>Information status</span><strong>Direct response · ' + escapeHtml(friendlyDate(partner.responseVerifiedAt)) + '</strong></div>' : '') +
        '</div>' +
        (partner.category === 'accommodations' ? '<p class="recommendationsEstimateNote">Invoice estimate only. A matched pickup location suggests the guest stayed here, but it is not a confirmed lodging record.</p>' : '') +
        replyPanelMarkup(partner) +
        amenitiesMarkup(partner) +
        offeringsMarkup +
        termsMarkup +
        sourceNotesMarkup +
        '<div class="recommendationsDetailLabel">Attention</div>' +
        '<div class="recommendationsNotice">' + escapeHtml(partner.note || "No notes yet.") + '</div>' +
        '<div class="recommendationsDetailLabel">Follow-up tracking</div>' +
        '<div class="recommendationsFollowUpFields">' +
          '<label class="recommendationsField"><span>Next follow-up</span><input id="detailFollowUp" type="date" value="' + escapeHtml(partner.followUp || "") + '" /></label>' +
          '<label class="recommendationsField"><span>Owner</span><input id="detailOwner" value="' + escapeHtml(partner.owner || "") + '" placeholder="Assign owner" /></label>' +
          '<label class="recommendationsField recommendationsField--full"><span>Internal note</span><textarea id="detailNote">' + escapeHtml(partner.note || "") + '</textarea></label>' +
        '</div>' +
        '<button class="recommendationsSaveFollowUp" id="savePartnerTracking" type="button">Save tracking</button>' +
      '</div>';
  }

  async function copyText(value, label) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch (error) {
      var textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    showToast(label + " copied");
  }

  function switchCategory(category) {
    activeCategory = category;
    performance.setVisible(category === "accommodations");
    document.querySelectorAll("[data-category]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.category === category));
    });
    elements.title.textContent = CATEGORY_LABELS[category];
    var first = categoryPartners(category)[0];
    selectedId = first ? first.id : "";
    updateTypeOptions();
    renderCards();
  }

  function addPartner(formData) {
    var name = String(formData.get("name") || "").trim();
    var category = String(formData.get("category") || "accommodations");
    var id = "custom-" + Date.now();
    var partner = {
      id: id,
      custom: true,
      category: category,
      type: String(formData.get("type") || "Partner").trim(),
      name: name,
      area: String(formData.get("area") || "").trim(),
      status: "pending",
      statusText: "New entry",
      regularPrice: "—",
      ourPrice: "—",
      savings: "Pending",
      pricingBasis: "Pending",
      rateValidTo: "Pending",
      contact: String(formData.get("contact") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      website: String(formData.get("website") || "").trim(),
      recommendation: "pending",
      followUp: "",
      followUpDue: false,
      owner: "",
      preferred: false,
      estimateStatus: "not-matched",
      estimatedGuests: 0,
      estimatedStays: 0,
      lastGuestDate: "",
      breakfast: "To confirm",
      note: "New partner entry. Add pricing, service details, and review notes."
    };
    partners.push(partner);
    state.customPartners.push(partner);
    saveState();
    elements.form.reset();
    elements.dialog.close();
    updateMetrics();
    switchCategory(category);
    selectedId = id;
    renderCards();
    showToast(name + " added");
  }

  document.querySelectorAll("[data-category]").forEach(function (button) {
    button.addEventListener("click", function () { switchCategory(button.dataset.category); });
  });

  [elements.search, elements.type, elements.decision, elements.signal].forEach(function (element) {
    element.addEventListener(element === elements.search ? "input" : "change", renderCards);
  });

  document.querySelectorAll("[data-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      currentView = button.dataset.view;
      document.querySelectorAll("[data-view]").forEach(function (item) {
        item.setAttribute("aria-pressed", String(item === button));
      });
      renderCards();
    });
  });

  elements.cards.addEventListener("click", function (event) {
    var card = event.target.closest("[data-partner-id]");
    if (!card) return;
    var partner = partners.find(function (item) { return item.id === card.dataset.partnerId; });
    if (!partner) return;

    var copyButton = event.target.closest("[data-copy]");
    if (copyButton) {
      var copyKey = copyButton.dataset.copy;
      copyText(partner[copyKey], copyKey === "email" ? "Email" : "WhatsApp");
      return;
    }

    var decisionButton = event.target.closest("[data-decision]");
    if (decisionButton) {
      partner.recommendation = decisionButton.dataset.decision;
      storePartnerUpdate(partner);
      updateMetrics();
      renderCards();
      showToast("Recommendation updated");
      return;
    }

    var preferredButton = event.target.closest("[data-preferred]");
    if (preferredButton) {
      performance.toggle(partner.id).then(function () {
        if (preferredButton.isConnected) preferredButton.focus();
      });
      return;
    }

    var detailButton = event.target.closest("[data-view-detail]");
    if (detailButton) {
      selectedId = detailButton.dataset.viewDetail;
      expandedPartnerId = "";
      renderCards();
      window.requestAnimationFrame(function () {
        var heading = document.getElementById("selectedPartnerHeading");
        if (heading) { heading.focus({ preventScroll: true }); elements.detail.scrollIntoView({ behavior: "smooth", block: "start" }); }
      });
    }
  });

  elements.detail.addEventListener("click", function (event) {
    var partner = partners.find(function (item) { return item.id === selectedId; });
    if (!partner) return;

    var copyButton = event.target.closest("[data-detail-copy]");
    if (copyButton) {
      var copyKey = copyButton.dataset.detailCopy;
      copyText(partner[copyKey], copyKey === "email" ? "Email" : "WhatsApp");
      return;
    }

    if (event.target.closest("[data-copy-map]")) {
      copyText(partner.mapUrl, "Google Maps link");
      return;
    }

    if (event.target.closest("[data-copy-summary]")) {
      copyText(guestSummaryText(partner), "Guest summary");
      return;
    }

    if (event.target.closest("[data-copy-reply]")) {
      copyText(partner.replyDraft, "Reply draft");
      return;
    }

    if (event.target.closest("[data-mark-replied]")) {
      var nextState = !partner.replyAcknowledged;
      partners.filter(function (item) { return (item.replyTaskId || item.id) === (partner.replyTaskId || partner.id); }).forEach(function (item) {
        item.replyAcknowledged = nextState;
        storePartnerUpdate(item);
      });
      updateMetrics();
      renderCards();
      showToast(nextState ? "Reply marked as sent" : "Reply returned to queue");
      return;
    }

    if (event.target.closest("[data-toggle-enrichment]")) {
      expandedPartnerId = expandedPartnerId === partner.id ? "" : partner.id;
      renderDetail();
      return;
    }

    var preferredButton = event.target.closest("[data-detail-preferred]");
    if (preferredButton) {
      performance.toggle(partner.id).then(function () {
        if (preferredButton.isConnected) preferredButton.focus();
      });
      return;
    }

    if (event.target.id === "savePartnerTracking") {
      partner.followUp = document.getElementById("detailFollowUp").value;
      partner.owner = document.getElementById("detailOwner").value.trim();
      partner.note = document.getElementById("detailNote").value.trim();
      partner.followUpDue = isFollowUpDue(partner.followUp);
      storePartnerUpdate(partner);
      updateMetrics();
      renderCards();
      showToast("Tracking saved");
    }
  });

  document.getElementById("addRecommendation").addEventListener("click", function () {
    elements.dialog.showModal();
  });
  document.getElementById("closeRecommendationDialog").addEventListener("click", function () { elements.dialog.close(); });
  document.getElementById("cancelRecommendationDialog").addEventListener("click", function () { elements.dialog.close(); });
  elements.form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!elements.form.reportValidity()) return;
    addPartner(new FormData(elements.form));
  });

  async function loadGuestEstimates() {
    try {
      var response = await fetch("/api/admin/recommendation-guest-estimates/", { headers: { accept: "application/json" }, cache: "no-store" });
      var payload = await response.json().catch(function () { return {}; });
      if (!response.ok || !payload.ok || !Array.isArray(payload.estimates)) throw new Error(payload.message || "Estimate request failed");

      var byPartner = {};
      payload.estimates.forEach(function (estimate) { byPartner[estimate.partner_id] = estimate; });
      partners.forEach(function (partner) {
        if (partner.category !== "accommodations" || partner.custom) return;
        var liveEstimate = byPartner[partner.id];
        var estimate = liveEstimate || guestEstimateSnapshot[partner.id] || {};
        partner.estimateStatus = liveEstimate ? "ready" : (guestEstimateSnapshot[partner.id] ? "snapshot" : "ready");
        partner.estimatedGuests = Math.max(0, Number(estimate.estimated_guest_count) || 0);
        partner.estimatedStays = Math.max(0, Number(estimate.estimated_stay_count) || 0);
        partner.lastGuestDate = estimate.last_guest_date || "";
      });
      elements.dataStatus.textContent = "Invoice estimates live";
      elements.dataMessage.textContent = payload.source_last_tour_date ? "Completed tours through " + friendlyDate(payload.source_last_tour_date) + ". Same guest and property within 14 days counts as one estimated stay." : "Completed tours are matched by pickup location; repeat tours within 14 days are deduplicated.";
    } catch (error) {
      partners.forEach(function (partner) {
        if (partner.category !== "accommodations" || partner.custom) return;
        var estimate = guestEstimateSnapshot[partner.id];
        if (!estimate) {
          partner.estimateStatus = "unavailable";
          return;
        }
        partner.estimateStatus = "snapshot";
        partner.estimatedGuests = estimate.estimated_guest_count;
        partner.estimatedStays = estimate.estimated_stay_count;
        partner.lastGuestDate = estimate.last_guest_date;
      });
      elements.dataStatus.textContent = "Invoice snapshot";
      elements.dataMessage.textContent = "Showing the latest verified invoice snapshot through Sep 24, 2026. Activate the workflow for automatic refreshes.";
    }
    renderCards();
  }

  updateMetrics();
  updateTypeOptions();
  renderCards();
  loadGuestEstimates();
  performance.refresh();
})();
