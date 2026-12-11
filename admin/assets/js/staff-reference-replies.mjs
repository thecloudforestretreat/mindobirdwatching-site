// Guest-ready answers for the Staff Info catalog. Keep booking, meal and policy
// details aligned with the current booking page, terms and approved staff rates.
const faqPages = {en: '/faqs/', es: '/es/preguntas-frecuentes-faq/'};
const bookingPages = {en: '/book-tour/', es: '/es/reservar-tour/'};
const toursPages = {en: '/tours/', es: '/es/tours/'};
const termsPages = {en: '/terms-conditions/', es: '/es/terminos-y-condiciones/'};
const nightPages = {en: '/activities/night-walk/', es: '/es/actividades/caminata-nocturna/'};

const faqs = [
  [59, 79, toursPages, {
    en: ['What type of tours do you offer?', 'We offer half-day and full-day birdwatching, private tours tailored to your interests, and activities such as waterfall hikes, tubing, and coffee or chocolate tours.'],
    es: ['¿Qué tipo de tours ofrecen?', 'Ofrecemos tours de avistamiento de aves de medio día y día completo, tours privados a tu medida y actividades como caminatas a cascadas, tubing y tours de café o chocolate.'],
  }],
  [60, 80, toursPages, {
    en: ['What times are the birdwatching tours?', 'Many birdwatching tours start around 5:00 a.m. Bird activity is often best near dawn, and some routes start later.', 'We’ll confirm the start time and meeting point for the tour you choose.'],
    es: ['¿A qué hora son los tours de avistamiento de aves?', 'Muchos tours de avistamiento empiezan alrededor de las 5:00 a. m. Suele haber más actividad de aves al amanecer y algunas rutas empiezan más tarde.', 'Te confirmaremos el horario y el punto de encuentro del tour que elijas.'],
  }],
  [61, 81, toursPages, {
    en: ['What is included in the birdwatching tour?', 'Inclusions depend on the tour you choose. We can confirm the guide, transport, reserve entry fees and use of binoculars for your specific tour.'],
    es: ['¿Qué incluye el tour de avistamiento de aves?', 'Lo que incluye depende del tour que elijas. Podemos confirmar el guía, el transporte, las entradas a las reservas y el uso de binoculares para tu tour.'],
  }],
  [62, 82, bookingPages, {
    en: ['Is there a limit on birdwatching tour size?', 'Shared tours are for compatible groups of 2–8 guests, subject to availability. For a private tour, tell us your group size so we can confirm the options.', 'Rates are based on at least two paying guests. If you’re traveling solo, we can check for a place in a confirmed group.'],
    es: ['¿Hay un límite de personas por tour?', 'Los tours compartidos son para grupos compatibles de 2 a 8 personas, según disponibilidad. Si prefieres un tour privado, dinos cuántas personas viajan y te confirmaremos las opciones.', 'Las tarifas se calculan con un mínimo de dos participantes pagados. Si viajas por tu cuenta, podemos consultar si hay cupo en un grupo confirmado.'],
  }],
  [63, 83, faqPages, {
    en: ['How many birds can we expect to see?', 'The number of species varies with the weather, route and bird activity that day. Wildlife sightings can’t be guaranteed.'],
    es: ['¿Cuántas aves podemos esperar ver?', 'El número de especies varía según el clima, la ruta y la actividad de las aves ese día. Los avistamientos de fauna no se pueden garantizar.'],
  }],
  [64, 84, faqPages, {
    en: ['Are the tours suitable for beginners?', 'Yes. Let us know if this is your first birdwatching tour. We can adapt the route, pace and explanations to your experience.'],
    es: ['¿Los tours son adecuados para principiantes?', 'Sí. Cuéntanos si es tu primer tour de avistamiento. Podemos adaptar la ruta, el ritmo y las explicaciones a tu experiencia.'],
  }],
  [65, 85, faqPages, {
    en: ['What should I bring for a birdwatching tour?', 'Bring comfortable walking shoes, a rain jacket, lightweight layers, water and insect repellent.', 'A small daypack helps keep your things dry and accessible. Bring binoculars or a camera if you have them.'],
    es: ['¿Qué debo llevar para un tour de avistamiento de aves?', 'Lleva zapatos cómodos para caminar, una chaqueta impermeable, ropa ligera en capas, agua y repelente de insectos.', 'Una mochila pequeña te ayudará a proteger tus cosas de la lluvia y tenerlas a mano. Si tienes binoculares o cámara, puedes llevarlos.'],
  }],
  [66, 86, faqPages, {
    en: ['Do I need to be physically fit for the tour?', 'It depends on the route. Some birding spots require little walking. Forest trails can have mud, steps and uneven ground.', 'Tell us what kind of walking you’re comfortable with so we can suggest a suitable route.'],
    es: ['¿Necesito estar en buena condición física?', 'Depende de la ruta. Algunos sitios de avistamiento requieren caminar poco. En los senderos del bosque puede haber lodo, gradas y terreno irregular.', 'Cuéntanos qué tipo de caminata te resulta cómoda para recomendarte una ruta adecuada.'],
  }],
  [67, 87, bookingPages, {
    en: ['How do I book a tour?', 'Send us your preferred date and group size here or request a tour using the booking link. We’ll confirm availability and the next steps.', 'If you have a preferred pace, target birds or photography goals, include those so we can suggest a route.'],
    es: ['¿Cómo reservo un tour?', 'Envíanos por aquí la fecha que prefieres y el número de personas, o solicita el tour en el enlace de reservas. Te confirmaremos la disponibilidad y los próximos pasos.', 'Si tienes un ritmo de caminata, especies o fotos en mente, cuéntanos para recomendarte una ruta.'],
  }],
  [68, 88, toursPages, {
    en: ['Do you offer private tours?', 'Yes. We offer private tours for your own group and can plan around your pace, target birds or photography interests.'],
    es: ['¿Ofrecen tours privados?', 'Sí. Ofrecemos tours privados para tu grupo y podemos planificar la ruta según su ritmo, las aves que quieran buscar o sus intereses de fotografía.'],
  }],
  [69, 89, faqPages, {
    en: ['What happens if it rains?', 'Light rain is common in the cloud forest. Tours usually go ahead when conditions are safe. If needed, we’ll adjust the route or contact you about a change.'],
    es: ['¿Qué pasa si llueve?', 'La llovizna es común en el bosque nublado. Por lo general, el tour se realiza si las condiciones son seguras. Si hace falta, ajustaremos la ruta o te avisaremos de algún cambio.'],
  }],
  [70, 90, faqPages, {
    en: ['Are the tours child-friendly?', 'We can suggest an easier route and a pace suitable for your family. Tell us the children’s ages so we can check which tours are appropriate.', 'Age limits can vary with the route and conditions.'],
    es: ['¿Los tours son aptos para niños?', 'Podemos sugerir una ruta sencilla y un ritmo adecuado para tu familia. Dinos las edades de los niños para revisar qué tours les convienen.', 'Los límites de edad pueden variar según la ruta y las condiciones.'],
  }],
  [71, 91, faqPages, {
    en: ['Do you offer transportation from Quito?', 'Yes. We can arrange a private transfer from Quito for an additional fee. If you prefer to travel by bus, we can help with directions.'],
    es: ['¿Ofrecen transporte desde Quito?', 'Sí. Podemos coordinar un traslado privado desde Quito con un costo adicional. Si prefieres ir en bus, podemos orientarte.'],
  }],
  [72, 92, faqPages, {
    en: ['What language does your guide speak?', 'Our local guides lead tours in Spanish and conversational English.'],
    es: ['¿En qué idioma habla el guía?', 'Nuestros guías locales dirigen tours en español y en inglés conversacional.'],
  }],
  [73, 93, faqPages, {
    en: ['Can I use my own binoculars or camera gear?', 'Yes, you’re welcome to bring your binoculars or camera gear. If you need to borrow binoculars or use a spotting scope, let us know so we can confirm what’s available for your tour.'],
    es: ['¿Puedo usar mis propios binoculares o equipo de cámara?', 'Sí, puedes traer tus binoculares o tu equipo de fotografía. Si necesitas binoculares prestados o quieres usar un telescopio de observación, avísanos para confirmar qué equipo está disponible en tu tour.'],
  }],
  [74, 94, faqPages, {
    en: ['Do you help with bird photography?', 'Yes. Our guides can help you locate birds and find a good angle. Tell us about your gear and the birds you hope to photograph so we can suggest a suitable route.'],
    es: ['¿Ayudan con fotografía de aves?', 'Sí. Nuestros guías pueden ayudarte a localizar aves y elegir un buen ángulo. Cuéntanos qué equipo llevas y qué aves quieres fotografiar para recomendarte una ruta.'],
  }],
  [75, 95, faqPages, {
    en: ['Which species can we expect to see?', 'Depending on the route and season, we may see toucans, tanagers, hummingbirds or the Andean Cock-of-the-Rock.', 'Tell us which birds are on your list. We can plan a route around recent activity, although sightings can’t be guaranteed.'],
    es: ['¿Qué especies podemos ver?', 'Según la ruta y la temporada, podríamos ver tucanes, tangaras, colibríes o el gallo de la peña andino.', 'Cuéntanos qué aves quieres ver. Podemos elegir la ruta según la actividad reciente, aunque no podemos garantizar los avistamientos.'],
  }],
  [76, 96, '', {
    en: ['Are breakfast and lunch available?', 'Breakfast (US$5 per person) and lunch (US$15 per person) are optional add-ons, subject to availability and advance confirmation.', 'Please tell us about any dietary needs before booking.'],
    es: ['¿Hay opciones de desayuno y almuerzo?', 'El desayuno (US$5 por persona) y el almuerzo (US$15 por persona) son opcionales, sujetos a disponibilidad y confirmación previa.', 'Cuéntanos si tienes alguna necesidad alimentaria antes de reservar.', 'El almuerzo esta incluido en los tours de dia completo?'],
  }],
  [77, 97, nightPages, {
    en: ['Are night tours available?', 'Yes. We offer guided night walks in Mindo. Please book in advance.', 'We look for frogs, insects and other nocturnal wildlife. Sightings vary.'],
    es: ['¿Hay tours nocturnos?', 'Sí. Ofrecemos caminatas nocturnas guiadas en Mindo. Es necesario reservar con anticipación.', 'Buscamos ranas, insectos y otros animales nocturnos. Los avistamientos varían.'],
  }],
  [78, 98, termsPages, {
    en: ['What is your cancellation policy?', 'Please send cancellation requests in writing. Refund eligibility depends on when we receive your notice and any non-recoverable fees or supplier costs that apply.', 'We can confirm how the terms apply to your booking.'],
    es: ['¿Cuál es su política de cancelación?', 'Por favor, envía la solicitud de cancelación por escrito. El reembolso depende de cuándo recibamos el aviso y de los cargos o costos de proveedores que no se puedan recuperar.', 'Podemos confirmar cómo se aplican los términos a tu reserva.'],
  }],
  [111, 112, '', {
    en: ['What payment options do you offer?', 'We usually use Stripe for card payments or Zelle where available. Ask us which options apply to your booking, and we’ll send you the payment instructions.', 'For a card payment, use the secure Stripe link or invoice we send you.'],
    es: ['¿Qué opciones de pago ofrecen?', 'Por lo general, usamos Stripe para pagos con tarjeta o Zelle cuando está disponible. Pregúntanos qué opciones aplican a tu reserva y te enviaremos las instrucciones de pago.', 'Para pagar con tarjeta, usa el enlace seguro o la factura de Stripe que te enviemos.'],
  }],
];

const socials = [
  [99, 105, 'https://www.instagram.com/mindobirdwatching/', {
    en: ['Instagram', 'See photos and short clips from Mindo Bird Watching on Instagram.'],
    es: ['Instagram', 'Mira fotos y videos cortos de Mindo Bird Watching en Instagram.'],
  }],
  [100, 106, 'https://www.tiktok.com/@mindobirdwatching', {
    en: ['TikTok', 'Watch short clips from our Mindo tours on TikTok.'],
    es: ['TikTok', 'Mira videos cortos de nuestros tours en Mindo en TikTok.'],
  }],
  [101, 107, 'https://www.facebook.com/mindobirdwatching', {
    en: ['Facebook', 'You can find Mindo Bird Watching on Facebook.'],
    es: ['Facebook', 'Puedes encontrar a Mindo Bird Watching en Facebook.'],
  }],
  [102, 108, 'https://www.youtube.com/@MindoBirdWatching', {
    en: ['YouTube', 'Watch our birdwatching videos and tour clips on YouTube.'],
    es: ['YouTube', 'Mira nuestros videos de aves y recorridos en YouTube.'],
  }],
  [103, 109, 'https://g.page/r/CdMlIYMGgBIvEAE/review', {
    en: ['Google Reviews', 'Thanks for joining us! If you’d like to share how the tour went, we’d appreciate a review on Google.'],
    es: ['Reseñas en Google', '¡Gracias por acompañarnos! Si quieres contar cómo te fue en el tour, agradeceríamos tu reseña en Google.'],
  }],
  [104, 110, '/shop/', {
    en: ['Gift Shop', 'Here’s the link to the Mindo Bird Watching gift shop.'],
    es: ['Tienda online', 'Aquí tienes el enlace a la tienda de Mindo Bird Watching.'],
  }],
];

export function questionHeading(title) {
  const end = title.indexOf('?');
  return end < 0 ? title : title.slice(0, end + 1);
}

function titleKey(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}|[¿?]/gu, '').toLowerCase().trim();
}

const records = new Map();
for (const [category, rows] of [['questions', faqs], ['social', socials]]) {
  for (const [enId, esId, destination, locales] of rows) {
    for (const [language, numericId] of [['en', enId], ['es', esId]]) {
      const [title, short, expanded, legacyTitle = title] = locales[language];
      const path = typeof destination === 'string' ? destination : destination[language];
      const record = {
        title, short, detailed: [short, expanded].filter(Boolean).join('\n\n'),
        path, translationKey: `reference-${enId}`,
      };
      records.set(`${category}:${language}-${String(numericId).padStart(4, '0')}`, record);
      records.set(`${category}:${language}:${titleKey(legacyTitle)}`, record);
    }
  }
}

export function staffReferenceReply(category, language, id, title) {
  if (category !== 'questions' && category !== 'social') return undefined;
  const heading = category === 'questions' ? questionHeading(title) : title;
  return records.get(`${category}:${id}`) || records.get(`${category}:${language}:${titleKey(heading)}`);
}
