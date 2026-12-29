const { origin } = window.location;

window.addEventListener("message", (event) => {
    if (event.source === window.opener && event.origin === origin && event.data?.action === "updateContent") {
        document.getElementById("panel-container").innerHTML = event.data.content;
    }
});

window.addEventListener("pagehide", () => window.opener?.postMessage("closePanel", origin));
window.opener?.postMessage("routePanelReady", origin);