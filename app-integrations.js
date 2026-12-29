/* Boot the integrations page: load connection status, then paint every card. */
(async function () {
  try {
    await initConnectCard();
  } catch (e) {}
  renderGithubCard();
  renderGscCard();
  renderGaCard();
  renderComposioGithub();
  if (location.hash) {
    var target = document.querySelector(location.hash);
    if (target && target.scrollIntoView) target.scrollIntoView();
  }
})();
