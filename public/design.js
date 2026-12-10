/* Palette plate 001 (English Red #d96629 + Cerulian Blue #0093a5); see docs/DESIGN-OUTLOOK.md and THIRD_PARTY_NOTICES.md. */
(function () {
  'use strict';
  const colors = {
    civic: '#d96629',
    commerce: '#0093a5',
    retail: '#e2953b',
    homes: '#c5a56e',
    apartments: '#d17b58',
    industry: '#5a6772',
    mosque: '#2d8a88',
    education: '#2563a8',
    // Healthcare celadon: the palette's own green (--ok #2bb071) lightened 35%
    // toward the ink (#f5f0dc), so it stays in the brand family and reads apart
    // from the teal religious and commerce tones.
    healthcare: '#72c696',
    unknown: '#b4b0a3'
  };

  function classify(p) {
    const use = p['building:use'] || p.building;
    if (p.amenity === 'place_of_worship' || ['mosque','church','temple','shrine'].includes(use)) return 'mosque';
    if (['school','college','university','kindergarten'].includes(p.amenity) || ['school','college','university','kindergarten'].includes(use)) return 'education';
    if (['hospital','clinic','pharmacy'].includes(p.amenity) || ['hospital','clinic'].includes(use)) return 'healthcare';
    if (p.office === 'government' || ['community_centre','townhall','courthouse','library','police','fire_station'].includes(p.amenity) || ['public','civic','government'].includes(use)) return 'civic';
    if (['industrial','warehouse','factory','service','utility','power'].includes(use)) return 'industry';
    if (['apartments','dormitory'].includes(use)) return 'apartments';
    if (['residential','house','detached','terrace','semidetached_house'].includes(use)) return 'homes';
    if ((p.shop && p.shop !== 'no') || ['marketplace','restaurant'].includes(p.amenity) || ['retail','restaurant'].includes(use)) return 'retail';
    if ((p.office && p.office !== 'no') || ['commercial','office','hotel'].includes(use)) return 'commerce';
    return 'unknown';
  }

  const paint = [
    'match',
    ['coalesce', ['get', 'use_class'], ['get', 'building'], ['get', 'amenity'], ['get', 'office'], ['get', 'class'], ['get', 'cls'], 'unknown'],
    // Palette 1 Anchor: Civic & Government -> English Red
    'civic', '#d96629',
    'government', '#d96629',
    'public', '#d96629',
    'townhall', '#d96629',
    'courthouse', '#d96629',
    'police', '#d96629',
    'fire_station', '#d96629',
    // Palette 1 Anchor: Commerce & Office -> Cerulian Blue
    'commerce', '#0093a5',
    'commercial', '#0093a5',
    'office', '#0093a5',
    'company', '#0093a5',
    'bank', '#0093a5',
    'hotel', '#0093a5',
    // Retail & Wholesale Markets -> Warm Amber
    'retail', '#e2953b',
    'supermarket', '#e2953b',
    'mall', '#e2953b',
    'marketplace', '#e2953b',
    'market', '#e2953b',
    'kiosk', '#e2953b',
    'restaurant', '#e2953b',
    // Homes -> Isabella Sand
    'homes', '#c5a56e',
    'residential', '#c5a56e',
    'house', '#c5a56e',
    'detached', '#c5a56e',
    'terrace', '#c5a56e',
    // Apartments & Housing Towers -> Terracotta Brick
    'apartments', '#d17b58',
    'dormitory', '#d17b58',
    // Industry & RMG Factories -> Industrial Slate
    'industry', '#5a6772',
    'industrial', '#5a6772',
    'warehouse', '#5a6772',
    'factory', '#5a6772',
    'manufacture', '#5a6772',
    'service', '#5a6772',
    'utility', '#5a6772',
    'power', '#5a6772',
    // Religious & Mosques -> Mosque Jade Teal
    'mosque', '#2d8a88',
    'place_of_worship', '#2d8a88',
    'temple', '#2d8a88',
    'church', '#2d8a88',
    'shrine', '#2d8a88',
    // Education -> Academic Lapis
    'school', '#2563a8',
    'university', '#2563a8',
    'college', '#2563a8',
    'kindergarten', '#2563a8',
    'education', '#2563a8',
    // Healthcare -> Medical Celadon
    'hospital', '#72c696',
    'clinic', '#72c696',
    'pharmacy', '#72c696',
    'healthcare', '#72c696',
    // Default neutral ground
    '#b4b0a3'
  ];

  const heightColours = {
    published: '#0093a5',
    measured: '#d9583b',
    floors: '#e68a2e',
    google: '#257da4',
    ghsl: '#6e8c82',
    unknown: '#47555e'
  };
  const archiveConfidence = ['match', ['get', 'hs'],
    'measured', heightColours.measured, 'floors', heightColours.floors,
    'google', heightColours.google, 'ghsl', heightColours.ghsl, heightColours.unknown];
  const referenceConfidence = ['match', ['get', 'height_method'],
    'published-project-height', heightColours.published, 'osm-height-tag', heightColours.measured,
    ['estimated-from-levels', 'estimated-from-building-levels'], heightColours.floors, heightColours.unknown];
  let showHeight = false;

  window.DhakaDesign = { colors, classify, paint, heightColours, archiveConfidence, referenceConfidence, render };

  function render(confidence = showHeight) {
    showHeight = confidence;
    const bn = document.documentElement.lang === 'bn';
    const node = document.getElementById('building-key');
    if (!node) return;
    const key = `${bn ? 'bn' : 'en'}:${confidence ? 'height' : 'use'}`;
    if (node.dataset.legend === key) return;
    node.dataset.legend = key;
    const wasOpen = node.querySelector('details')?.open;
    const focusSummary = document.activeElement === node.querySelector('summary');
    const items = confidence ? [
      { color: heightColours.published, en: 'Published project height', bn: 'প্রকাশিত প্রকল্পের উচ্চতা' },
      { color: heightColours.measured, en: 'OSM height tag', bn: 'OSM উচ্চতার ট্যাগ' },
      { color: heightColours.floors, en: 'Estimate from floor count', bn: 'তলার সংখ্যা থেকে অনুমান' },
      { color: heightColours.google, en: 'Google 2.5D · 2023', bn: 'গুগল ২.৫ডি · ২০২৩' },
      { color: heightColours.ghsl, en: 'GHSL · 2018', bn: 'GHSL · ২০১৮' },
      { color: heightColours.unknown, en: 'Unknown · flat', bn: 'অজানা · সমতল' }
    ] : [
      { key: 'civic', color: colors.civic, en: 'Civic / Gov (Palette 1 Red)', bn: 'নাগরিক / সরকার (প্যালেট ১ লাল)' },
      { key: 'commerce', color: colors.commerce, en: 'Commerce / Office (Palette 1 Blue)', bn: 'বাণিজ্য / অফিস (প্যালেট ১ নীল)' },
      { key: 'retail', color: colors.retail, en: 'Retail / Markets', bn: 'খুচরা ও পাইকারি বাজার' },
      { key: 'apartments', color: colors.apartments, en: 'Apartments / Towers', bn: 'অ্যাপার্টমেন্ট ও ফ্ল্যাট' },
      { key: 'homes', color: colors.homes, en: 'Houses / Residential', bn: 'আবাসিক বাড়ি' },
      { key: 'mosque', color: colors.mosque, en: 'Mosques / Religious', bn: 'মসজিদ ও ধর্মীয় স্থান' },
      { key: 'education', color: colors.education, en: 'Education / Campus', bn: 'শিক্ষা ও বিশ্ববিদ্যালয়' },
      { key: 'healthcare', color: colors.healthcare, en: 'Healthcare / Hospitals', bn: 'হাসপাতাল ও স্বাস্থ্য' },
      { key: 'industry', color: colors.industry, en: 'Industry / RMG / EPZ', bn: 'শিল্প ও তৈরি পোশাক' },
      { key: 'unknown', color: colors.unknown, en: 'Use unknown', bn: 'ব্যবহার অজানা' },
    ];
    const title = confidence ? (bn ? 'উচ্চতার উৎস' : 'Height sources') : (bn ? 'ভবনের ধরন' : 'Building types');
    const note = confidence
      ? (bn ? 'উচ্চতা ও তার উৎস দেখতে ভবন নির্বাচন করুন।' : 'Select a building to see its height and source.')
      : (bn ? 'OSM ও Overture-এ নথিভুক্ত ধরন অনুযায়ী রং। ধরন অজানা হলে নিরপেক্ষ রং।' : 'Colours follow mapped OSM and Overture classes. Unknown uses are neutral.');
    node.innerHTML = `<details name="map-key"${wasOpen ? ' open' : ''}><summary>${title}</summary><div class="building-swatches">${items.map(it => `<span><i style="background:${it.color}"></i>${bn ? it.bn : it.en}</span>`).join('')}</div><p>${note}</p></details>`;
    if (focusSummary) node.querySelector('summary')?.focus();
  }

  document.addEventListener('DOMContentLoaded', () => render());
  window.addEventListener('atlas:language', () => render());
})();
