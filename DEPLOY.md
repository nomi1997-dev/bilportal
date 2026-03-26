# Deploy

## Lokal eller intern server

1. Kjør `npm install`
2. Kjør `npm run build`
3. Sett `SESSION_SECRET` til en lang og unik verdi
4. Start med `npm start`

## Flere enheter på samme nettverk

- Kjør portalen på en maskin med fast lokal IP
- Åpne `http://SERVER-IP:3000`
- Sørg for at port `3000` er tilgjengelig på det interne nettverket

## Anbefalt videre oppsett

- Kjør appen bak Nginx eller Caddy
- Legg på HTTPS
- Ta backup av `data/portal.sqlite` og `uploads/`
- Flytt sessions til en persistent store hvis dette skal i drift
