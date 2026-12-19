// Native Android builds do not require PWA registration.

export const registerSW = () => {
  return async () => {};
};