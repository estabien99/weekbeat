import type { Story } from '../../core/index.ts';

/** Wer hat den Takt geklaut? (#210): a detective story without a thief. Written for Weekbeat. */
export const takt: Story = {
  id: 'takt',
  name: { de: 'Wer hat den Takt geklaut?', en: 'Who stole the beat?' },
  teaser: {
    de: 'Eine Stadt ohne Takt, eine Kommissarin und eine Katze, die nur zum Duschen da war.',
    en: 'A town without a beat, an inspector and a cat that only came for the shower.',
  },
  collects: { de: 'Beweise', en: 'Evidence' },
  episodes: [
    {
      title: { de: 'Die Stadt stolpert', en: 'The town stumbles' },
      scenes: [
        {
          title: { de: 'Montag, kurz nach ungefähr', en: 'Monday, a little past roughly' },
          lines: [
            {
              text: {
                de: 'In Viertelstadt ist der Takt weg. Die Kirchturmuhr schlägt „so um die drei“, die Ampel blinkt Jazz, und die Blaskapelle ist seit gestern nicht fertig geworden.',
                en: 'The beat has gone missing in Quarterton. The church clock strikes “around three”, the traffic light blinks jazz, and the brass band hasn’t managed to finish since yesterday.',
              },
            },
            {
              text: {
                de: 'Kommissarin Klick braucht Verstärkung. „Können Sie bis vier zählen?“ Du kannst. „Dann sind Sie ab sofort unsere Expertise.“',
                en: 'Inspector Click needs help. “Can you count to four?” You can. “Then as of now you are our expert.”',
              },
            },
          ],
        },
        {
          title: { de: 'Zwei Spuren', en: 'Two leads' },
          lines: [
            {
              text: {
                de: 'Oben im Uhrturm lag der Takt immer auf einem Samtkissen. Jetzt liegen dort ein Mohnkrümel und ein nasser Pfotenabdruck.',
                en: 'Up in the clock tower, the beat always lay on a velvet cushion. Now there is a poppy seed crumb and a wet paw print.',
              },
            },
            {
              text: {
                de: 'Klick klappt den Notizblock auf. „Eins nach dem anderen. Falls das noch geht.“',
                en: 'Click opens her notepad. “One thing after another. If that still works.”',
              },
            },
          ],
          choices: [
            {
              id: 'crumb',
              label: { de: 'Dem Krümel nachgehen', en: 'Follow the crumb' },
              find: { de: 'Ein Mohnkrümel, sehr gut verpackt', en: 'A poppy seed crumb, very well wrapped' },
            },
            {
              id: 'paw',
              label: { de: 'Dem Pfotenabdruck nachgehen', en: 'Follow the paw print' },
              find: { de: 'Ein Pfotenabdruck in Gips', en: 'A paw print in plaster' },
            },
          ],
        },
        {
          title: { de: 'Eine Aussage', en: 'A statement' },
          lines: [
            {
              if: 'crumb',
              text: {
                de: 'Der Bäcker knetet seit gestern gegen den Strich, seine Brötchen sind eckig. Aber er erinnert sich: Jede Nacht holt jemand vier Mohnbrötchen. Immer vier. Immer pünktlich.',
                en: 'The baker has been kneading against the grain since yesterday, his rolls are square. But he remembers: every night someone picks up four poppy seed rolls. Always four. Always on time.',
              },
            },
            {
              if: 'paw',
              text: {
                de: 'Die Spur führt ins Hallenbad. Am Beckenrand sitzt eine Katze mit nassen Pfoten und verweigert die Aussage. Der Bademeister übersetzt: „Sie sagt, sie war nur zum Duschen da.“',
                en: 'The trail leads to the swimming pool. At the edge sits a cat with wet paws, refusing to give a statement. The lifeguard translates: “She says she only came for the shower.”',
              },
            },
            {
              if: 'paw',
              text: {
                de: 'Dann schiebt sie dir einen Fahrschein zu. Mit nur einer Pfote. Profi.',
                en: 'Then she slides you a train ticket. With just one paw. A professional.',
              },
            },
            {
              text: {
                de: 'Alles deutet auf den Bahnhof. Gleis vier.',
                en: 'Everything points to the station. Platform four.',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Gleis vier', en: 'Platform four' },
      scenes: [
        {
          title: { de: 'Der Nachtzug', en: 'The night train' },
          lines: [
            {
              text: {
                de: 'Der Nachtzug fährt ab, wenn ihm danach ist. Das ist gut für die Ermittlung und schlecht für alle anderen.',
                en: 'The night train leaves when it feels like it. That is good for the investigation and bad for everyone else.',
              },
            },
            {
              if: 'crumb',
              text: {
                de: 'Auf Bank vier liegt eine Papiertüte. Leer. Mohn.',
                en: 'On bench four there is a paper bag. Empty. Poppy seeds.',
              },
            },
            {
              if: 'paw',
              text: {
                de: 'Die Katze ist auch da. Sie sagt, das sei Zufall. Der Bademeister ist nicht dabei, also ist das nur eine Vermutung.',
                en: 'The cat is here too. She says it is a coincidence. The lifeguard is not around, so that is only a guess.',
              },
            },
          ],
        },
        {
          title: { de: 'Zwei Verdächtige', en: 'Two suspects' },
          lines: [
            {
              text: {
                de: 'Im Wartesaal sitzt ein Herr mit einem Koffer. Der Koffer tickt. Daneben trinkt eine Dame Tee und rührt um: eins, zwei, drei. Pause.',
                en: 'In the waiting room sits a gentleman with a suitcase. The suitcase is ticking. Next to him a lady is drinking tea and stirring: one, two, three. Pause.',
              },
            },
            {
              text: {
                de: '„Auffällig“, flüstert Klick. „Beide“, flüsterst du.',
                en: '“Suspicious”, whispers Click. “Both”, you whisper.',
              },
            },
          ],
          choices: [
            {
              id: 'suitcase',
              label: { de: 'Nach dem Koffer fragen', en: 'Ask about the suitcase' },
              find: { de: 'Sieben Wecker, alle beleidigt', en: 'Seven alarm clocks, all offended' },
            },
            {
              id: 'tea',
              label: { de: 'Tee mittrinken', en: 'Join her for tea' },
              find: { de: 'Eine Teetasse mit einem Hinweis am Boden', en: 'A teacup with a clue at the bottom' },
            },
          ],
        },
        {
          title: { de: 'Das fehlende Viertel', en: 'The missing quarter' },
          lines: [
            {
              if: 'suitcase',
              text: {
                de: 'Im Koffer liegen sieben Wecker. Der Herr ist Vertreter. Ohne Takt klingeln sie, wann sie wollen, und sie wollen oft. Er schenkt sie dir. Er wirkt erleichtert.',
                en: 'There are seven alarm clocks in the suitcase. The gentleman is a salesman. Without the beat they ring whenever they like, and they like to. He gives them to you. He seems relieved.',
              },
            },
            {
              if: 'tea',
              text: {
                de: 'Der Tee schmeckt nach Walzer. Am Boden der Tasse steht eine Adresse. „Ich dachte schon, es liest nie jemand zu Ende“, sagt die Dame.',
                en: 'The tea tastes of waltz. At the bottom of the cup there is an address. “I was starting to think nobody ever reads to the end”, says the lady.',
              },
            },
            {
              text: {
                de: 'Beide sagen dasselbe: Wer etwas über die Vier wissen will, muss dorthin, wo es nur drei gibt. Ins Tanzlokal „Zum Dreiviertel“.',
                en: 'Both say the same: if you want to know about the four, go where there are only three. To the dance hall “The Three-Quarter”.',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Zum Dreiviertel', en: 'The Three-Quarter' },
      scenes: [
        {
          title: { de: 'Eins, zwei, drei', en: 'One, two, three' },
          lines: [
            {
              text: {
                de: 'Hier läuft seit 1911 derselbe Walzer. Die Tische haben drei Beine, die Treppe hat drei Stufen, und wer bis vier zählt, bekommt Blicke.',
                en: 'The same waltz has been playing here since 1911. The tables have three legs, the stairs have three steps, and if you count to four you get looks.',
              },
            },
            {
              if: 'suitcase',
              text: {
                de: 'Die Wecker schweigen. Zum ersten Mal. Sie haben Respekt.',
                en: 'The alarm clocks are silent. For the first time. They are showing respect.',
              },
            },
            {
              if: 'tea',
              text: {
                de: 'Der Türsteher sieht die Teetasse und tritt zur Seite. „Freunde der Dame.“',
                en: 'The doorman sees the teacup and steps aside. “Friends of the lady.”',
              },
            },
          ],
        },
        {
          title: { de: 'Verdeckte Ermittlung', en: 'Undercover' },
          lines: [
            {
              text: {
                de: 'Hinter der Bühne streitet jemand leise. Es fällt das Wort „vier“. Zweimal. Also acht.',
                en: 'Behind the stage someone is arguing quietly. The word “four” is mentioned. Twice. So, eight.',
              },
            },
            {
              text: {
                de: 'Klick zieht den Hut tiefer. „Wir brauchen einen Plan. Oder eine Garderobe.“',
                en: 'Click pulls down her hat. “We need a plan. Or a cloakroom.”',
              },
            },
          ],
          choices: [
            {
              id: 'dance',
              label: { de: 'Unauffällig mittanzen', en: 'Blend in and dance' },
              find: { de: 'Eine Tanzkarte mit Geständnis', en: 'A dance card with a confession' },
            },
            {
              id: 'cloak',
              label: { de: 'In der Garderobe lauschen', en: 'Listen in the cloakroom' },
              find: { de: 'Ein Kleiderbügel, der alles gehört hat', en: 'A coat hanger that heard everything' },
            },
          ],
        },
        {
          title: { de: 'Gar kein Diebstahl', en: 'Not a theft at all' },
          lines: [
            {
              if: 'dance',
              text: {
                de: 'Ihr tanzt so unauffällig, dass ihr den ersten Preis gewinnt. Auf der Tanzkarte steht in sehr gleichmäßiger Schrift: „Bin kurz weg. Der Takt.“',
                en: 'You blend in so well that you win first prize. The dance card says, in very even handwriting: “Back soon. The beat.”',
              },
            },
            {
              if: 'cloak',
              text: {
                de: 'Zwischen den Mänteln hört ihr alles: Niemand hat den Takt geklaut. Er hat seinen Mantel geholt, sich bedankt und ist gegangen. Der Kleiderbügel bestätigt das. Er hängt noch leicht nach.',
                en: 'Among the coats you hear it all: nobody stole the beat. It picked up its coat, said thank you and left. The coat hanger confirms this. It is still swinging a little.',
              },
            },
            {
              text: {
                de: 'Klick streicht das Wort „Diebstahl“ durch und schreibt „Ausflug“. Darunter: „See?“',
                en: 'Click crosses out the word “theft” and writes “outing”. Below it: “Lake?”',
              },
            },
          ],
        },
      ],
    },
    {
      title: { de: 'Die Vier macht Pause', en: 'The four takes a break' },
      scenes: [
        {
          title: { de: 'Am See', en: 'At the lake' },
          lines: [
            {
              text: {
                de: 'Da liegt er. Im Liegestuhl, mit Sonnenhut und Limonade: der Takt. Die Wellen kommen an, wie sie wollen. Er sieht zu und zählt nicht mit.',
                en: 'There it is. In a deck chair, with a sun hat and lemonade: the beat. The waves come in as they please. It is watching and not counting.',
              },
            },
            {
              if: 'dance',
              text: {
                de: '„Schöner Walzer übrigens“, sagt er, ohne aufzusehen.',
                en: '“Lovely waltz, by the way”, it says without looking up.',
              },
            },
            {
              if: 'cloak',
              text: {
                de: 'Über der Lehne hängt sein Mantel. Ohne Bügel. Der Kleiderbügel seufzt.',
                en: 'Its coat hangs over the back. Without a hanger. The coat hanger sighs.',
              },
            },
            {
              text: {
                de: '„Seit 1612 kein freier Tag“, sagt der Takt. „Ich wollte nur mal wissen, wie sich eine Pause anhört.“',
                en: '“Not a day off since 1612”, says the beat. “I just wanted to know what a rest sounds like.”',
              },
            },
          ],
        },
        {
          title: { de: 'Der Fall und der Liegestuhl', en: 'The case and the deck chair' },
          lines: [
            {
              text: {
                de: 'In der Ferne schlägt die Kirchturmuhr siebeneinhalb. Die Stadt braucht ihn. Aber er sieht wirklich gemütlich aus.',
                en: 'In the distance the church clock strikes seven and a half. The town needs it. But it does look very comfortable.',
              },
            },
            {
              text: {
                de: 'Klick sieht dich an. „Sie sind die Expertise.“',
                en: 'Click looks at you. “You are the expert.”',
              },
            },
          ],
          choices: [
            {
              id: 'contract',
              label: { de: 'Einen freien Tag aushandeln', en: 'Negotiate a day off' },
              find: {
                de: 'Ein Vertrag mit freiem Tag, dreifach gestempelt',
                en: 'A contract with a day off, stamped three times',
              },
            },
            {
              id: 'chair',
              label: { de: 'Erst mal dazulegen', en: 'Lie down as well, for now' },
              find: { de: 'Ein zweiter Liegestuhl', en: 'A second deck chair' },
            },
          ],
        },
        {
          title: { de: 'Und vier', en: 'And four' },
          lines: [
            {
              if: 'contract',
              text: {
                de: 'Der Vertrag ist kurz: sechs Tage Takt, ein Tag See. Der Takt unterschreibt mit vier Kreuzen. Am freien Tag spielt die Stadt ab jetzt einfach Jazz.',
                en: 'The contract is short: six days of beat, one day of lake. The beat signs with four crosses. On its day off, the town will simply play jazz from now on.',
              },
            },
            {
              if: 'chair',
              text: {
                de: 'Aus fünf Minuten wird ein Nachmittag. Dann steht der Takt von allein auf, klopft sich den Sand ab und sagt: „So. Jetzt habe ich wieder Lust.“',
                en: 'Five minutes turn into an afternoon. Then the beat gets up by itself, brushes off the sand and says: “Right. Now I feel like it again.”',
              },
            },
            {
              text: {
                de: 'Zurück in Viertelstadt schlägt die Uhr genau vier. Die Blaskapelle ist endlich fertig und fängt vor Freude gleich noch mal an.',
                en: 'Back in Quarterton, the clock strikes exactly four. The brass band finally finishes and is so happy that it starts all over again.',
              },
            },
            {
              if: 'crumb',
              text: {
                de: 'Der Bäcker behält die eckigen Brötchen. Sie rollen nicht vom Tisch.',
                en: 'The baker keeps the square rolls. They don’t roll off the table.',
              },
            },
            {
              if: 'paw',
              text: {
                de: 'Die Katze bekommt eine Dauerkarte fürs Hallenbad. Sie hatte nie gefragt, aber sehr deutlich geschaut.',
                en: 'The cat gets a season ticket for the pool. She never asked, but she did look very clearly.',
              },
            },
            {
              if: 'suitcase',
              text: {
                de: 'Die sieben Wecker klingeln zum ersten Mal gleichzeitig. Es klingt fast wie Applaus.',
                en: 'The seven alarm clocks ring at the same time for once. It almost sounds like applause.',
              },
            },
            {
              if: 'tea',
              text: {
                de: 'Die Dame rührt ihren Tee: eins, zwei, drei. Und vier. „Ach“, sagt sie, „so geht das weiter.“',
                en: 'The lady stirs her tea: one, two, three. And four. “Oh”, she says, “so that is how it goes on.”',
              },
            },
            {
              text: {
                de: 'Klick klappt den Notizblock zu. Fall gelöst. Verhaftet wurde niemand, eingeladen wurden alle.',
                en: 'Click closes her notepad. Case solved. Nobody was arrested, everybody was invited.',
              },
            },
          ],
        },
      ],
    },
  ],
};
