# Visual Air Canvas

Draw in the air with your hand. A webcam tracks your fingers and the app turns a pinch into a pen stroke. Everything runs in the browser on your own computer: no server, no account, and no internet after setup.

## Run it

You need Node 22 or newer, and internet for the first two commands only.

```bash
npm install
npm run setup   # downloads the models (about 135 MB) into public/
npm run dev     # works offline from here on
```

Open the address it prints. The camera only works on `localhost` or over HTTPS, so opening it from a phone through your computer's IP address won't work.
