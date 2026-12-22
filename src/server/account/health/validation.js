import Boom from '@hapi/boom';

export const validateProbe = {
  query: false,
  headers(headers) {
    // Hapi skips payload parsing for GET.
    if (headers['transfer-encoding'] || Number(headers['content-length'] ?? 0) !== 0) {
      throw Boom.badRequest();
    }
    return headers;
  },
};
