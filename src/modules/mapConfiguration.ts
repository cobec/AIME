/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { map } from "./layers.js";
import { getElement } from "../dom.js";

await Promise.all([
    customElements.whenDefined("arcgis-map"),
    customElements.whenDefined("arcgis-scene")
]);

export const mapElement = getElement("view-div", "arcgis-map");
export const sceneElement = getElement("inset-div", "arcgis-scene");

mapElement.map = map;
sceneElement.map = map;

function configurePopup(viewElement: typeof mapElement | typeof sceneElement) {
    const popup = viewElement.popupElement;
    if (!popup) {
        throw new Error("The ArcGIS view did not initialize its popup.");
    }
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
    getElement("btn3d", "calcite-button").disabled = true;
});
