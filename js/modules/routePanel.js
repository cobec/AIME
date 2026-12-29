window.addEventListener('beforeunload', () => {
    if (window.opener) {
        window.opener.postMessage('closePanel', '*');
    }
});

window.addEventListener('message', (event) => {
    if (event.data.action === 'updateContent') {
        document.getElementById('panel-container').innerHTML = event.data.content;
    }
});