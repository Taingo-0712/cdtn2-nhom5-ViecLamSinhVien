import { httpClient } from './httpClient.js';

export const locationApi = {
  provinces: options => httpClient('/api/locations/provinces', options),
  wards: (provinceCode, options) => httpClient(`/api/locations/wards?${new URLSearchParams({ province_code: provinceCode })}`, options),
};
