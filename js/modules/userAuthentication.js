/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

const [OAuthInfo, esriId] = await $arcgis.import([
    "@arcgis/core/identity/OAuthInfo.js",
    "@arcgis/core/identity/IdentityManager.js"
]);

export async function authenticateUser() {
    const info = new OAuthInfo({
        appId: "ewP4KhzNqP19llp8",
        portalUrl: "https://cobec.maps.arcgis.com",
        authNamespace: "portal_oauth_inline",
        flowType: "auto",
        popup: false
    });

    esriId.registerOAuthInfos([info]);
    await esriId.getCredential(`${info.portalUrl}/sharing`);
}