import { getElement } from "../dom.js";

const { origin } = window.location;

window.addEventListener("message", (event) => {
    if (event.source === window.opener && event.origin === origin
        && event.data?.action === "updateContent" && typeof event.data.content === "string") {
        getElement("panel-container", "div").innerHTML = event.data.content;
    }
});

window.addEventListener("pagehide", () => window.opener?.postMessage("closePanel", origin));
window.opener?.postMessage("routePanelReady", origin);