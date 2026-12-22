import { success } from '../response.js';

export function createJournalHandlers(service) {
  function handle(operation, status = 200) {
    return async (request, h) => {
      const data = await operation(request.auth.credentials, request.params, request.payload);
      return h.response(success(data)).code(status);
    };
  }
  return {
    list: handle(service.list),
    get: handle(service.get),
    create: handle((credentials, params, input) => service.create(credentials, input), 201),
    update: handle(service.update),
    remove: handle(service.remove),
    addSpread: handle(service.addSpread, 201),
    updateSpread: handle(service.updateSpread),
    removeSpread: handle(service.removeSpread),
    duplicate: handle(service.duplicate, 201),
  };
}
