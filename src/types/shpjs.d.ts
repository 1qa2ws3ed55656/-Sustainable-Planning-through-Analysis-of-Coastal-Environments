declare module 'shpjs' {
  function shp(
    input: ArrayBufferLike | Uint8Array | string
  ): Promise<GeoJSON.FeatureCollection | GeoJSON.FeatureCollection[]>;
  export default shp;
}
