# Audio Avatar - Iframe Test Setup

## Files Needed

```
project/
├── parent.html          (NEW - main page with iframe)
├── iframe-test.html     (NEW - runs inside iframe)
├── client.js           (YOUR EXISTING FILE - no changes needed)
└── backend/            (your existing backend)
```

## Setup Instructions

http://localhost:5173/parent.html

### 1. File Placement
- Put `parent.html`, `iframe-test.html`, and `client.js` in the same directory
- Make sure your backend is running at `wss://ai-avatar-dev.visuel.ly/ws`

### 2. Serve the Files
You MUST serve these via HTTP/HTTPS (not file://), because:
- Microphone permissions require HTTPS (or localhost)
- WebSocket connections require a server context
- Iframes have restrictions on `file://` protocol

**Options:**

**Option A - Python (simplest):**
```bash
# In your project directory
python3 -m http.server 8080
# Then open: http://localhost:8080/parent.html
```

**Option B - Node.js:**
```bash
npx http-server -p 8080
# Then open: http://localhost:8080/parent.html
```

**Option C - VS Code:**
- Install "Live Server" extension
- Right-click `parent.html` → "Open with Live Server"

### 3. Test on Chrome Desktop

1. Open `http://localhost:8080/parent.html`
2. Click "Start Mic" inside the iframe
3. **Expected alerts:** `3, 1, 2` (in that order)
4. **Expected:** Mic permission prompt, then audio plays

### 4. Test on Safari Mobile

1. Get your computer's local IP: `ipconfig` (Windows) or `ifconfig` (Mac/Linux)
2. On iPhone/iPad, open Safari and go to: `http://YOUR_IP:8080/parent.html`
3. Click "Start Mic" inside the iframe
4. **Expected alerts:** `1, 2, 3` (in that order)
5. **Expected:** Mic permission prompt, then audio plays

## What to Watch For

### ✅ Success Indicators:
- Microphone permission prompt appears
- All debug alerts fire (3, 1, 2 or 1, 2, 3)
- Console shows: `[LiveKit] connected & mic published`
- You hear audio from the assistant

### ❌ Failure Indicators:

**If no mic permission prompt:**
- Iframe `allow="microphone"` might not be working
- Browser blocking iframe mic access
- Check console for: `NotAllowedError` or `PermissionDeniedError`

**If alerts stop at DEBUG-3:**
- Mic created but not publishing
- Check: WebSocket connection to backend

**If no audio:**
- Check: `trackSubscribed` event firing?
- Check: Any `play()` errors in console?
- Safari specific: Audio element not unlocked properly

**If Safari completely fails:**
- Try removing `sandbox` attribute from iframe (security risk, but tests if that's the issue)
- Check if same-origin policy is blocking

## Debugging Tips

### Chrome DevTools:
1. Right-click inside iframe → "Inspect"
2. Check Console tab for errors
3. Check Network tab for WebSocket connection

### Safari Mobile Debugging:
1. On Mac: Safari → Develop → [Your iPhone] → Select page
2. Console will show all errors
3. Look for: `NotAllowedError`, `AbortError`, `NotSupportedError`

## Known Issues & Solutions

### Issue: "Mic permission denied in iframe"
**Solution:** Some browsers block mic in cross-origin iframes. Try:
```html
<!-- Add to parent.html iframe tag -->
<iframe ... allow="microphone *">
```

### Issue: "Audio won't play in Safari iframe"
**Solution:** Audio element might need explicit user gesture in iframe context
- The `Start Mic` button click should unlock it
- If not, Safari might need the audio element created earlier

### Issue: "WebSocket connection fails"
**Solution:** 
- Check backend is running
- Check `Config.WS_URL` in `client.js` points to correct backend
- CORS might be blocking from localhost → check backend CORS settings

## Success Criteria

✅ **Chrome Desktop:** Alerts `3, 1, 2` → Audio plays  
✅ **Safari Mobile:** Alerts `1, 2, 3` → Audio plays  

If both work, your code is iframe-compatible! 🎉

## Next Steps

Once working in iframe:
1. Remove all `alert()` statements
2. Integrate into your 20,000 line codebase
3. Test in production environment
