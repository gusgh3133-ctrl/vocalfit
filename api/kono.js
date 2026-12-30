// Retired Kono endpoint. No imports, request body parsing, authentication or storage.
const APP_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];
export default function handler(req, res) {
    const origin = req.headers && req.headers.origin;
    if (APP_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        return res.end();
    }
    res.statusCode = 410;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ready: false, retired: true, error: '코노대결은 운영을 종료했어요.' }));
}
