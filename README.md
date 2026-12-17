# Football Tactics

Tabelë taktike profesionale për trajnerët e futbollit – **Windows** dhe **Android** nga i njëjti kod.

## Çfarë ka versioni 0.1

**Studio taktike**
- Fusha 11v11, 9v9, 7v7 dhe 5v5, me 9 lloje vijash: standarde, vetëm kufiri, pa vija, 3 zona, 5 korsi, lojë pozicionale, 18 zona, rrjetë dhe stërvitje.
- Kamera: fusha e plotë, gjysma, 1/3 e fundit ose zona e portës. Orientimi horizontal ose vertikal. Mund të zgjidhni ngjyrat e barit dhe të vijave.
- Dy ekipe me ngjyra, model fanelle, stemë dhe listë lojtarësh. Formacionet e gatshme vendosen me 1 klik (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 3-4-3, 5-3-2, 4-1-4-1 dhe formacione 9v9, 7v7, 5v5).
- 14 pajisje: top, kon, disk, shtyllë, flamur, portë, portë e vogël, shkallë, pengesë, manekin, rreth, trajner, joker dhe thes topash.
- 7 lloje shigjetash: vrapim, pasim, driblim, gjuajtje, bllokim, vijë dhe vijë e ndërprerë. Secila mund të jetë e drejtë, e lakuar ose me dorë të lirë.
- Zona (drejtkëndësh ose elips) dhe tekst.
- Gomë, zhbëj/ribëj, dyfishim dhe pasqyrim i skemës.

**Animacion (deri në 5 hapa)**
- Hapat lëvizen me kohështrirje të butë ose lineare.
- Gjurmët e lëvizjes (Ghost Trail) për ekipin vendas, kundërshtarin dhe topin.
- **Gjenerim automatik nga shigjetat**: vizatoni shigjeta nga lojtarët ose topi dhe shtypni "Nga shigjetat".
- Posedimi i topit shënohet automatikisht.

**Eksport & ndarje**
- PNG në HD, Full HD+ ose 4K, në formatet 16:9, 4:3, Instagram 1:1, 4:5 dhe Story 9:16.
- Video MP4/WebM në 720p ose 1080p, me 30 ose 60 FPS.
- PDF A4 me stemën e klubit. Ka 5 modele: fletë ushtrimi, skemë e madhe, hap pas hapi, të gjitha skemat dhe plani i seancës.
- Ndarje me kod: dërgoni kodin me WhatsApp ose email, dhe marrësi e hap te "Hap nga kodi".

**Biblioteka**
- Shabllone të gatshme: formacione, akademi U-13/U-15, rondo, posedim, gjuajtje, presing, ndërtim nga mbrapa, kundërsulm, kënd dhe gjuajtje e lirë.
- Biblioteka personale: ruani skemat tuaja për t'i ripërdorur.

## Ndërtimi

```bash
npm ci
npm run dev        # në shfletues: http://localhost:5173
npm run electron   # programi desktop
npm run dist:win   # instaluesi .exe për Windows (në Windows)
npm run android:apk  # .apk (kërkon Android SDK + JDK 21)
```

### Ndërtimi automatik në GitHub
Çdo `push` në `main` ndërton në **Actions** instaluesin për Windows dhe APK-në për Android. Shkarkimi bëhet nga *Artifacts*.

Për një version zyrtar me faqe shkarkimi:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

Kjo krijon një **Release** me `.exe` dhe `.apk`.

> APK-ja është version *debug*. Instalohet direkt në telefon nëse lejoni "Instalim nga burime të panjohura". Për Google Play duhet një çelës nënshkrimi (keystore).

## Struktura
- `src/`: aplikacioni (TypeScript, Canvas 2D)
- `electron/`: dritarja e Windows
- `android/`: projekti Android (Capacitor)
- `.github/workflows/build.yml`: ndërtimi automatik

## Në vazhdim
- Pamja 3D e stadiumit
- 37 shabllone për U-13 deri U-19
- Planifikimi i stërvitjes, pajisjet, mikrocikli (MD-4 → MD+1) dhe pjesëmarrja
- Lista e lojtarëve dhe Matchday Pack
