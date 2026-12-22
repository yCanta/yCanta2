# yCanta2
is a yCanta rewrite designed to quickly create, manage, and present/export songs and songbooks for Christian worship offline or online on any browser/device.  It is open source, written in HTML5/javascript and uses, pdfKit, PouchDB to store data locally, and couchDB in the cloud.

# Current status
Songs and Songbooks can be edited, exported, and presented

User management is functional and it syncs all instances when connected to a couchdb server

# Recent Changes
* 6/10/24 - launched

# Libraries
* List.js v2.3.0 (http://listjs.com) by Jonny Strömberg (http://javve.com) slightly modified.
* PDFKit v0.21.0 (https://github.com/foliojs/pdfkit/releases/tag/v0.21.0), the browser build `js/pdfkit.standalone.js` from the npm package
* Noto Naskh Arabic and Noto Sans Devanagari fonts, for Hindi and Arabic in PDFs (https://notofonts.github.io), SIL Open Font License (fonts/OFL.txt)
* Notyf (https://github.com/caroso1222/notyf/releases/tag/3.0.0)
* JSZip v3.2.1 - (http://stuartk.com/jszip)
* jQuery.toTextarea.js v0.4.0(converted to vanilla) (https://github.com/UziTech/jquery.toTextarea.js)
* PouchDB v7.0.0 (http://pouchdb.com)
* PouchDB-authentication (https://github.com/pouchdb-community/pouchdb-authentication/releases/tag/v1.1.3)
* PouchDB in-memory plugin 7.0.0 (https://github.com/rvagg/memdown)
* Sheet music (#175), in `music-libs/`, unchanged from the npm registry and fetched only when a song's music is first shown:
  * OpenSheetMusicDisplay 3.0.0 (https://github.com/opensheetmusicdisplay/opensheetmusicdisplay), BSD-3-Clause (`music-libs/opensheetmusicdisplay-3.0.0.LICENSE.txt`)
  * svg-to-pdfkit 0.1.8 (https://github.com/alafr/SVG-to-PDFKit), MIT (`music-libs/svg-to-pdfkit-0.1.8.LICENSE.txt`)
  * Hyphenopoly 6.1.0 (https://github.com/mnater/Hyphenopoly), MIT (`music-libs/hyphenopoly-6.1.0/LICENSE`): its `hyphenopoly.module.js` and the English (`en-us`) and Spanish (`es`) patterns
