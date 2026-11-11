---
name: "carica-prodotto"
description: "Carica un prodotto nell'e-commerce da una o più foto: chiede i dati mancanti, genera foto e video con Higgsfield, controlla la fedeltà e crea il prodotto in bozza con l'MCP del negozio."
---

# Carica prodotto

Porta un prodotto dalla foto fatta col telefono alla scheda nel negozio. Servono due server MCP collegati: Higgsfield (generazione) e quello del negozio (scrittura nel catalogo). Se uno dei due manca, dillo e fermati.

Regola generale: il prodotto nelle immagini deve essere quello vero. Una foto bella ma infedele è uno scarto.

## 1. Raccogli i dati

Guarda le foto allegate e ricava da solo quello che si vede: tipo di oggetto, forma, colori, materiali evidenti, scritte.

Chiedi in un solo messaggio soltanto quello che manca:

- nome del prodotto
- prezzo
- se le foto mostrano colori diversi: sono varianti dello stesso prodotto o prodotti separati?
- se vuole anche il video (costa molto più delle foto, vedi sotto)

Non chiedere stile, modello, formato o altri dettagli tecnici: li decidi tu.

Se nelle foto compare un marchio o un logo di terzi, segnalalo prima di procedere.

## 2. Prepara le foto

Le foto sono file locali e Higgsfield non li vede.

1. Chiama `media_upload` con i nomi dei file.
2. Carica ogni file sull'URL ricevuto con una richiesta PUT (curl).
3. Chiama `media_confirm` con gli id.

Se ci sono più foto dello stesso prodotto, usa come riferimento quella più nitida e meglio illuminata. Se una foto è buia o mossa, dillo: il colore del risultato dipende dalla foto di partenza.

## 3. Stima il costo e chiedi conferma

Leggi il saldo con `balance` e verifica i prezzi con `get_cost: true`. Valori misurati l'ultima volta: 2 crediti per immagine, 35 crediti per un video di 5 secondi.

Mostra il totale previsto e aspetta l'ok prima di generare.

## 4. Genera

Carica il workflow `product-photoshoot` con `get_workflow_instructions` e segui le sue regole per costruire i prompt.

Per ogni prodotto genera con `generate_image_batch`:

- un packshot su fondo neutro, formato 1:1
- una foto ambientata coerente con il tipo di prodotto, formato 4:5, in un ambiente curato e luminoso (per una tazza o altre stoviglie: una cucina ordinata o una tavola apparecchiata). Non riprendere mai l'ambiente della foto originale: da quella prendi solo il prodotto.

In ogni prompt descrivi il prodotto con i dettagli visti nella foto e chiedi di mantenerli identici. Chiedi esplicitamente nessun logo e nessuna scritta aggiunta.

Attendi con `jobs_wait`. Non rigenerare un job lento: aspetta.

Il video si genera solo se richiesto, con `generate_video`, dopo il controllo del passo 5:

- parti dalla foto ambientata approvata, mai dalla foto originale: l'ambiente in cui è stata scattata la foto non deve comparire nel video
- nel prompt descrivi la stessa ambientazione curata (per una tazza: una cucina luminosa, luce naturale, piano di lavoro pulito) e un movimento di camera lento
- chiedi di mantenere identico il prodotto, senza loghi né scritte aggiunte

Se l'ambientata è stata scartata, non fare il video partendo dalla foto originale: dillo e chiedi come procedere.

Controlla il video con gli stessi criteri del passo 5. Scartalo anche se l'ambiente somiglia a quello della foto originale invece che all'ambientata.

## 5. Controllo qualità (obbligatorio)

Scarica ogni risultato e aprilo. Confrontalo con la foto originale e verifica:

- forma e proporzioni (altezza rispetto alla larghezza, manici, bordi)
- colore e finitura
- scritte e grafiche: testo corretto, stesso carattere, nessun elemento inventato
- loghi o marchi comparsi per errore, anche sullo sfondo
- difetti evidenti (geometrie deformate, oggetti doppi)

Per ogni immagine dai un esito: ok, da correggere, scartata.

Se un'immagine è da correggere, fai una sola correzione mirata usando quell'immagine come riferimento e cambiando solo il difetto. Ricontrolla. Se il difetto resta, scartala e dillo.

Non dichiarare mai un'immagine verificata senza averla aperta.

## 6. Crea il prodotto in bozza

Con i tool del server negozio:

1. Scrivi una descrizione di due o tre frasi basata solo su ciò che si vede. Non inventare misure, capacità, materiali o provenienza.
2. Crea il prodotto come bozza con nome, descrizione e prezzo.
3. Allega i media approvati passando gli URL: prima il packshot (immagine principale), poi l'ambientata, poi il video. Registra anche la foto originale, senza mostrarla in galleria.

Non allegare immagini scartate.

## 7. Riepilogo e stop

Mostra:

- prodotto creato e media allegati
- esito del controllo per ogni immagine, con i difetti trovati
- crediti spesi (saldo prima e dopo) e tempo impiegato

Poi fermati. Pubblica solo quando l'utente scrive ok.