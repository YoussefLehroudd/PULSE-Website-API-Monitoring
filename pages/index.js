export default {
  fetch(request, env) {
    return env.ENGINE.fetch(request);
  },
};
