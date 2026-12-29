/* Boot the integrations page: load connection status, then paint every card. */
(async function () {
  try {
    await initConnectCard();
  } catch (e) {}
  renderGithubCard();
  renderGscCard();
  renderGaCard();
  renderComposioGithub();
})();
