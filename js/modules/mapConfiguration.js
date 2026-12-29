/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { map } from "./layers.js";

await Promise.all([
    customElements.whenDefined("arcgis-map"),
    customElements.whenDefined("arcgis-scene")
]);

export const mapElement = document.getElementById("view-div");
export const sceneElement = document.getElementById("inset-div");

mapElement.map = map;
sceneElement.map = map;

function configurePopup(viewElement) {
    const popup = viewElement.popupElement;
    popup.dockEnabled = true;
    popup.dockOptions = { position: "bottom-right", breakpoint: false };
}

await mapElement.viewOnReady();
configurePopup(mapElement);

export const mapView = mapElement.view;

export const sceneReady = sceneElement.viewOnReady().then(() => {
    configurePopup(sceneElement);
    return sceneElement.view;
});

sceneReady.catch((error) => {
    console.error("Could not initialize the ArcGIS scene:", error);
    document.getElementById("btn3d").disabled = true;
});
