import Boom from '@hapi/boom';

export function profileUpdate(payload) {
  if (
    !payload ||
    Object.keys(payload).length !== 1 ||
    !Object.hasOwn(payload, 'display_name') ||
    typeof payload.display_name !== 'string'
  ) {
    throw Boom.badRequest();
  }

  const name = payload.display_name.normalize('NFC');
  if (
    /[^\p{L}\p{M}\p{N}\p{Zs}.'’·‐‑-]/u.test(name) ||
    /\p{Default_Ignorable_Code_Point}/u.test(name) ||
    !/[\p{L}\p{N}]/u.test(name)
  ) {
    throw Boom.badRequest();
  }
  const displayName = name.trim().replace(/\p{Zs}+/gu, ' ');
  if ([...displayName].length > 100) throw Boom.badRequest();
  return { display_name: displayName };
}
