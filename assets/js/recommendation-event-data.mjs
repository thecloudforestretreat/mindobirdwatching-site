export const lodgingIds = [
  'terrabambu', 'mindo-glambird', 'mindoloft', 'cabanas-armonia',
  'el-septimo-paraiso', 'sachatamia', 'casa-de-vista-alta',
  'bellavista-cloud-forest', 'mindo-eco', 'roca-mia',
  'royal-river-suites', 'toucan-platinum-suites',
];

export const recommendationEvents = [
  'recommendation_map_use',
  'lodging_profile_view',
  'partner_booking_click',
  'partner_website_click',
  'tour_inquiry_completed',
];

const mapActions = ['filter_type', 'filter_radius', 'sort', 'show_lodging', 'lodging_pin', 'cluster',
  'landmark_photo', 'fit_all', 'reset', 'expand', 'collapse', 'drag_toggle', 'drag', 'zoom_in',
  'zoom_out', 'walking_directions', 'driving_directions'];

export function recommendationFields(name, input) {
  if (!recommendationEvents.includes(name) || !input || typeof input !== 'object') return null;
  const { surface, lodging_id, map_action, placement, booking_provider, lodging_option, recommendation_assist } = input;
  if (!['recommendations_hub', 'lodging_profile', 'tour_request'].includes(surface)) return null;
  if ((surface === 'tour_request') !== (name === 'tour_inquiry_completed')) return null;
  if (lodging_id && !lodgingIds.includes(lodging_id)) return null;
  if (surface === 'lodging_profile' && !lodging_id) return null;
  const fields = { surface };
  if (lodging_id) fields.lodging_id = lodging_id;
  if (name === 'recommendation_map_use') {
    if (!mapActions.includes(map_action) || placement !== 'recommendation_map') return null;
    fields.map_action = map_action;
    fields.placement = placement;
  }
  if (name === 'lodging_profile_view' && surface !== 'lodging_profile') return null;
  if (name === 'partner_booking_click' || name === 'partner_website_click') {
    if (surface !== 'lodging_profile'
        || !['recommendation_map', 'lodging_hero', 'lodging_content'].includes(placement)
        || !['airbnb', 'cloudbeds', 'direct'].includes(booking_provider)) return null;
    fields.placement = placement;
    fields.booking_provider = booking_provider;
    if (lodging_id === 'mindo-eco' && ['chalet', 'suite', 'glamping'].includes(lodging_option)) {
      fields.lodging_option = lodging_option;
    }
  }
  if (name === 'tour_inquiry_completed') {
    if (!['hub', 'profile', 'none'].includes(recommendation_assist)
        || (recommendation_assist === 'profile') !== Boolean(lodging_id)) return null;
    fields.recommendation_assist = recommendation_assist;
  }
  return fields;
}
