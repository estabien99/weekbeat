import type { Story } from '../../core/index.ts';

/** Die Bandtour (#218): a road trip with a bus that goes "pling". Written for Weekbeat. Jokes about buses and sheep, never about bodies or training. */
export const bandtour: Story = {
  id: 'bandtour',
  name: { de: 'Die Bandtour', en: 'The band tour' },
  teaser: {
    de: 'Ein Bus, der „pling“ macht, ein Schaf mit Ortskenntnis und eine Band ohne Steckdose.',
    en: 'A bus that goes “pling”, a sheep that knows the way and a band without a socket.',
  },
  collects: { de: 'Im Bus dabei', en: 'On the bus' },
  episodes: [
    {
      title: { de: 'Der Bus macht Geräusche', en: 'The bus makes noises' },
      scenes: [
        {
          title: { de: 'Pling', en: 'Pling' },
          lines: [
            {
              text: {
                de: 'Noch 40 Kilometer bis zum Kellerclub, eurem ersten Auftritt. Der Bus macht „pling“. Der Drummer sagt, das sei Absicht.',
                en: '40 kilometres to the cellar club, your first gig. The bus goes “pling”. The drummer says that is on purpose.',
              },
            },
            {
              text: {
                de: 'Die Bassistin hat das Geräusch schon Günther genannt. Der Keyboarder sucht im Handbuch unter P. Dort steht nur: „Bitte nicht.“',
                en: 'The bassist has already named the noise Günther. The keyboard player looks under P in the manual. All it says is: “Please don’t.”',
              },
            },
          ],
        },
        {
          title: { de: 'Eine Gabelung', en: 'A fork in the road' },
          lines: [
            {
              text: {
                de: 'Pling. Pling. Günther wird schneller. Links zeigt ein Schild zur Werkstatt von Tante Gerda. Rechts steht ein Schaf und schaut wissend.',
                en: 'Pling. Pling. Günther is speeding up. On the left, a sign points to Aunt Gerda’s garage. On the right stands a sheep with a knowing look.',
              },
            },
            { text: { de: 'Alle schauen dich an. Das Schaf auch.', en: 'Everyone looks at you. So does the sheep.' } },
          ],
          choices: [
            {
              id: 'gerda',
              label: { de: 'Zu Tante Gerda', en: 'To Aunt Gerda' },
              find: { de: 'Gerdas Löffel', en: 'Gerda’s spoon' },
            },
            {
              id: 'sheep',
              label: { de: 'Dem Schaf folgen', en: 'Follow the sheep' },
              find: { de: 'Das Schaf', en: 'The sheep' },
            },
          ],
        },
        {
          title: { de: 'Doch noch ein Konzert', en: 'A concert after all' },
          lines: [
            {
              if: 'gerda',
              text: {
                de: 'Tante Gerda repariert den Bus mit einem Löffel. Wie, will sie nicht sagen. Als Dank spielt ihr auf ihrem 80. Geburtstag, und der wird lauter als jeder Kellerclub.',
                en: 'Aunt Gerda fixes the bus with a spoon. She won’t say how. As a thank-you you play at her 80th birthday, which gets louder than any cellar club.',
              },
            },
            {
              if: 'gerda',
              text: {
                de: 'Zum Abschied schenkt sie euch den Löffel. „Falls er wieder singt.“ Gemeint ist der Bus. Hoffentlich.',
                en: 'When you leave, she gives you the spoon. “In case it sings again.” She means the bus. Hopefully.',
              },
            },
            {
              if: 'sheep',
              text: {
                de: 'Das Schaf kennt eine Abkürzung: über eine Wiese, durch einen Bach und mitten auf ein Dorffest. Dort fehlt gerade eine Band.',
                en: 'The sheep knows a shortcut: across a meadow, through a stream and right into a village fair. They happen to be missing a band.',
              },
            },
            {
              if: 'sheep',
              text: {
                de: 'Nach dem letzten Lied sitzt das Schaf auf dem Beifahrersitz. Angeschnallt. Niemand spricht es an.',
                en: 'After the last song the sheep is in the passenger seat. Wearing its seat belt. Nobody brings it up.',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Live im Radio', en: 'Live on the radio' },
      scenes: [
        {
          title: { de: 'Sendung in fünf Minuten', en: 'On air in five' },
          lines: [
            {
              text: {
                de: 'Radio Rundum hat angerufen, das kleinste Studio des Landes. Ihr passt alle hinein, solange niemand einatmet.',
                en: 'Radio Rundum called, the smallest studio in the country. You all fit in, as long as nobody breathes in.',
              },
            },
            {
              if: 'gerda',
              text: {
                de: 'Der Löffel klappert in der Jackentasche. Die Tontechnikerin nickt: „Schöne Höhen.“',
                en: 'The spoon rattles in a jacket pocket. The sound engineer nods: “Lovely treble.”',
              },
            },
            {
              if: 'sheep',
              text: {
                de: 'Das Schaf wartet vor der Tür. Es hat einen Besucherausweis. Woher, bleibt offen.',
                en: 'The sheep waits outside. It has a visitor’s pass. Nobody knows from where.',
              },
            },
          ],
        },
        {
          title: { de: 'Ein Name für die Ewigkeit', en: 'A name for eternity' },
          lines: [
            {
              text: {
                de: 'Rotes Licht. Der Moderator strahlt ins Mikrofon: „Und hier sind sie, live bei uns: Die Wandleuchten!“',
                en: 'Red light. The presenter beams into the microphone: “And here they are, live with us: The Wall Lamps!”',
              },
            },
            {
              text: {
                de: 'So heißt ihr nicht. Aber 300 Menschen haben es gerade gehört, und einer davon hat schon geklatscht.',
                en: 'That is not your name. But 300 people have just heard it, and one of them has already clapped.',
              },
            },
          ],
          choices: [
            {
              id: 'lamps',
              label: { de: 'Ab jetzt heißen wir so', en: 'That’s our name now' },
              find: { de: '200 Shirts der Wandleuchten', en: '200 Wall Lamps shirts' },
            },
            {
              id: 'polite',
              label: { de: 'Höflich korrigieren', en: 'Politely correct him' },
              find: { de: 'Ein sehr amtliches Bandschild', en: 'A very official band sign' },
            },
          ],
        },
        {
          title: { de: 'Der Anruf', en: 'The call' },
          lines: [
            {
              if: 'lamps',
              text: {
                de: 'Ihr spielt drei Lieder, und jedes handelt plötzlich von Lampen. Es läuft erstaunlich gut.',
                en: 'You play three songs, and suddenly each one is about lamps. It goes surprisingly well.',
              },
            },
            {
              if: 'lamps',
              text: {
                de: 'Am Ausgang steht eine Kiste mit 200 Shirts: „Die Wandleuchten – Wir gehen nicht aus“. Der Moderator hatte so ein Gefühl.',
                en: 'At the exit there is a box with 200 shirts: “The Wall Lamps – We don’t go out”. The presenter had a feeling.',
              },
            },
            {
              if: 'polite',
              text: {
                de: '„Entschuldigung, höflich korrigiert“, sagt der Moderator und schreibt mit. Seitdem heißt ihr im ganzen Sendegebiet „Die Höfliche Korrektur“.',
                en: '“Pardon me, politely corrected”, says the presenter and takes notes. Ever since, the whole region knows you as “The Polite Correction”.',
              },
            },
            {
              if: 'polite',
              text: {
                de: 'Ihr bekommt ein Schild mit Stempel. Es ist so amtlich, dass ihr damit überall parken dürft.',
                en: 'You get a sign with an official stamp. It is so official that you can park anywhere with it.',
              },
            },
            {
              text: {
                de: 'Dann klingelt das Studiotelefon: Das Waldfestival sucht noch eine Band. Für morgen.',
                en: 'Then the studio phone rings: the forest festival is still looking for a band. For tomorrow.',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Das Waldfestival', en: 'The forest festival' },
      scenes: [
        {
          title: { de: 'Schön hier', en: 'Nice place' },
          lines: [
            {
              text: {
                de: 'Die Bühne steht zwischen hohen Tannen, es riecht nach Harz und Pommes. Das Publikum sitzt schon auf Decken.',
                en: 'The stage stands between tall firs, it smells of resin and chips. The audience is already sitting on blankets.',
              },
            },
            {
              if: 'lamps',
              text: {
                de: 'Die ersten tragen eure Shirts. Eine Tanne auch.',
                en: 'The first ones are wearing your shirts. So is a fir tree.',
              },
            },
            {
              if: 'polite',
              text: {
                de: 'Euer Schild bekommt einen eigenen Parkplatz. Neben dem Bus, aber größer.',
                en: 'Your sign gets a parking space of its own. Next to the bus, but bigger.',
              },
            },
            {
              text: {
                de: 'Nur eine Frage hat sich bisher niemand gestellt: Wo ist hier eigentlich die Steckdose?',
                en: 'There is just one question nobody has asked so far: where exactly is the socket?',
              },
            },
          ],
        },
        {
          title: { de: 'Kein Strom', en: 'No power' },
          lines: [
            {
              text: {
                de: 'Es gibt keine. Der Synth sagt nichts mehr, und das ist bei ihm ernst.',
                en: 'There isn’t one. The synth has gone quiet, and with him that is serious.',
              },
            },
            {
              text: {
                de: 'Der Imbisswagen hätte Strom übrig. Auf einem Ast sitzt eine Eule und sieht aus, als hätte sie eine bessere Idee.',
                en: 'The snack van has power to spare. On a branch sits an owl that looks as if it had a better idea.',
              },
            },
          ],
          choices: [
            {
              id: 'fries',
              label: { de: 'Strom vom Imbisswagen', en: 'Power from the snack van' },
              find: { de: 'Lichterkette aus Pommesgabeln', en: 'Fairy lights made of chip forks' },
            },
            {
              id: 'owl',
              label: { de: 'Ohne Strom, mit Eule', en: 'No power, but an owl' },
              find: { de: 'Die Eule, jetzt Managerin', en: 'The owl, now your manager' },
            },
          ],
        },
        {
          title: { de: 'Zugabe im Dunkeln', en: 'An encore in the dark' },
          lines: [
            {
              if: 'fries',
              text: {
                de: 'Der Deal: Strom gegen ein Lied über Pommes. Es hat elf Strophen, und bei der Mayonnaise singen alle mit.',
                en: 'The deal: power for a song about chips. It has eleven verses, and everyone joins in on the mayonnaise.',
              },
            },
            {
              if: 'fries',
              text: {
                de: 'Der Imbisswagen hängt euch eine Lichterkette aus Pommesgabeln an den Bus. Sie leuchtet. Bitte nicht fragen.',
                en: 'The snack van puts fairy lights made of chip forks on your bus. They glow. Please don’t ask.',
              },
            },
            {
              if: 'owl',
              text: {
                de: 'Ihr spielt leise. So leise, dass man den Wald hört. Die Eule kommt genau auf der Vier, jedes Mal.',
                en: 'You play softly. So softly that you can hear the forest. The owl comes in on the four, every single time.',
              },
            },
            {
              if: 'owl',
              text: {
                de: 'Danach verhandelt sie eure Gage. Ihr bekommt das Doppelte und eine Maus. Die Maus lehnt ihr dankend ab.',
                en: 'Afterwards she negotiates your fee. You get twice as much and a mouse. You politely decline the mouse.',
              },
            },
            {
              text: {
                de: 'In der letzten Reihe klappt jemand ein Notizbuch zu: „Freitag. Große Halle.“',
                en: 'In the last row someone closes a notebook: “Friday. The big hall.”',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Die Große Halle', en: 'The big hall' },
      scenes: [
        {
          title: { de: 'Hintereingang', en: 'Stage door' },
          lines: [
            {
              text: {
                de: 'Die Halle ist so groß, dass sie ein eigenes Wetter hat. In der Garderobe steht euer Name an der Tür, beinahe richtig geschrieben.',
                en: 'The hall is so big that it has its own weather. Your name is on the dressing room door, spelled almost right.',
              },
            },
            {
              if: 'fries',
              text: {
                de: 'Die Lichterkette hängt schon. Der Hausmeister hat gefragt und es sofort bereut.',
                en: 'The fairy lights are already up. The caretaker asked and regretted it at once.',
              },
            },
            {
              if: 'owl',
              text: {
                de: 'Die Eule hat die Verträge gelesen. Nachts. Sie hat Anmerkungen.',
                en: 'The owl has read the contracts. At night. She has comments.',
              },
            },
            {
              text: {
                de: 'Dann, vom Parkplatz her, ganz leise: pling.',
                en: 'Then, very quietly, from the car park: pling.',
              },
            },
          ],
        },
        {
          title: { de: 'Günther', en: 'Günther' },
          lines: [
            {
              text: {
                de: 'Alle halten still. Pling. Die Bassistin zählt mit. Es ist genau der Ton, der eurem Lied die ganze Zeit gefehlt hat.',
                en: 'Everyone holds still. Pling. The bassist counts along. It is exactly the note your song has been missing all this time.',
              },
            },
            {
              text: {
                de: 'Noch zehn Minuten. Ohne Günther geht es nicht.',
                en: 'Ten minutes to go. It won’t work without Günther.',
              },
            },
          ],
          choices: [
            {
              id: 'bus',
              label: { de: 'Den Bus auf die Bühne fahren', en: 'Drive the bus on stage' },
              find: { de: 'Günther, jetzt festes Bandmitglied', en: 'Günther, now a full band member' },
            },
            {
              id: 'crowd',
              label: { de: 'Das Publikum macht pling', en: 'Let the audience go pling' },
              find: { de: 'Ein Pling aus 9.000 Kehlen', en: 'A pling from 9,000 throats' },
            },
          ],
        },
        {
          title: { de: 'Das Lied der Tour', en: 'The song of the tour' },
          lines: [
            {
              if: 'bus',
              text: {
                de: 'Der Bus passt durch das Tor, wenn jemand die Spiegel einklappt. Er bekommt den hellsten Scheinwerfer und den lautesten Applaus.',
                en: 'The bus fits through the gate once somebody folds in its mirrors. It gets the brightest spotlight and the loudest applause.',
              },
            },
            {
              if: 'crowd',
              text: {
                de: 'Du hebst die Hand, und 9.000 Menschen machen „pling“. Draußen auf dem Parkplatz antwortet der Bus.',
                en: 'You raise your hand and 9,000 people go “pling”. Out in the car park, the bus answers.',
              },
            },
            {
              if: 'gerda',
              text: {
                de: 'In der ersten Reihe schlägt Tante Gerda mit einem Ersatzlöffel den Takt.',
                en: 'In the front row, Aunt Gerda beats time with a spare spoon.',
              },
            },
            {
              if: 'sheep',
              text: {
                de: 'Das Schaf steht am Bühnenrand und tut, als wäre alles so geplant gewesen. Vielleicht war es das.',
                en: 'The sheep stands at the edge of the stage as if it had all been planned. Maybe it was.',
              },
            },
            {
              if: 'lamps',
              text: {
                de: '„Wir gehen nicht aus!“, ruft die ganze Halle.',
                en: '“We don’t go out!”, shouts the whole hall.',
              },
            },
            {
              if: 'polite',
              text: {
                de: '„Sehr gern geschehen“, sagt ihr ins Mikrofon. Die Halle bedankt sich zurück. Das dauert eine Weile.',
                en: '“You’re very welcome”, you say into the microphone. The hall thanks you back. This takes a while.',
              },
            },
            {
              text: {
                de: 'Und dann steigt ihr wieder ein. Irgendwo fehlt sicher noch eine Band.',
                en: 'And then you all climb back in. Surely somebody somewhere is still missing a band.',
              },
            },
          ],
        },
      ],
    },
  ],
};
