/**
 * How many instruments are quiet.
 *
 * The live gate used to count quiet *layers* and call them instruments. Two
 * bands of one instrument — MODIS Terra's daytime and night-time land surface
 * temperature — then read as two instruments, and a single upstream ingest
 * gap failed the release as though the pipeline were broken. The rule's own
 * words are the test: "two would suggest the pipeline, not the weather". One
 * instrument going quiet is the weather; two different instruments going
 * quiet at once is the pipeline.
 *
 * The instrument is the declared `provider`, not a guess parsed out of the
 * layer id, so the unit of counting is data the layer table already states.
 */

/**
 * @param {{layerId: string}[]} quietLayers layers with no usable observation anywhere
 * @param {{id: string, provider?: string}[]} measuredLayers the layer table
 * @returns {{instruments: string[], byInstrument: Record<string, string[]>, unknown: string[]}}
 */
export function quietInstruments(quietLayers, measuredLayers) {
  const providerOf = new Map(measuredLayers.map((layer) => [layer.id, layer.provider || null]));
  const byInstrument = {};
  const unknown = [];

  for (const quiet of quietLayers) {
    const provider = providerOf.get(quiet.layerId);
    if (!provider) {
      // A layer nobody can attribute must never be silently merged into
      // another instrument's count, or a real second failure would hide.
      unknown.push(quiet.layerId);
      continue;
    }
    byInstrument[provider] = byInstrument[provider] || [];
    byInstrument[provider].push(quiet.layerId);
  }

  return { instruments: Object.keys(byInstrument), byInstrument, unknown };
}

/**
 * The failure sentence, or null when the rule is satisfied.
 * An unattributable layer counts as its own instrument: the gate may not
 * pass by not knowing what it is looking at.
 */
export function quietInstrumentFailure(grouped) {
  const count = grouped.instruments.length + grouped.unknown.length;
  if (count <= 1) return null;
  const parts = grouped.instruments.map((provider) => `${provider} (${grouped.byInstrument[provider].join(", ")})`);
  for (const layerId of grouped.unknown) parts.push(`unattributed layer ${layerId}`);
  return `too many instruments are quiet at once: ${parts.join("; ")}`;
}
