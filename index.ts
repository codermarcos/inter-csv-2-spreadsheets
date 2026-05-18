import pkg from './package.json' with { type: 'json' };
import { createReadStream, createWriteStream, readdirSync } from 'fs';
import { Command, Option } from 'commander';
import { resolve, isAbsolute } from 'path';
import { parse } from 'csv';

import { select } from '@inquirer/prompts';
import ora from 'ora';

type CommanderOptions = {
  source: 'debit' | 'credit';
  folder: string;
};


const spinners = {
  starting: ora('starting...'),
  processing: ora('start processing...'),
  reading: ora('reading available files...'),
};

spinners.starting.start();

const program = new Command()
  .version(pkg.version)
  .name('process-inter-transactions')
  .description('Process a csv file from Inter bank and output a new csv file with the transactions classified by category and who made the transaction')
  .argument('[file]', 'csv file to process')
  .addOption(
    new Option('-s, --source <source>', 'from debit or credit')
      .choices(['debit', 'credit'])
      .default('credit')
  )
  .addOption(new Option('-f, --folder [folder]', 'folder containing csv files').default('.'))
  .parse();

const options = program.opts<CommanderOptions>();

if (!program.args.length) {
  console.log('⚠️ No options provided!');

  spinners.reading.start();
  const files = readdirSync(options.folder).filter((file) => file.endsWith('.csv'));

  if (!files.length) {
    spinners.reading.fail('No csv files found in the specified folder!');
    process.exit(1);
  }

  spinners.reading.stop();

  const file = await select({
    message: 'Select a csv file to process',
    choices: files.map((file) => ({ name: file, value: file })),
  });

  program.args.push(`${options.folder}/${file}`);
}

spinners.starting.succeed('All necessary options provided!');

spinners.processing.start();

const OUTPUT_FILE = isAbsolute(program.args.at(0)!) ? program.args.at(0)! : resolve('.', program.args.at(0)!);

const writer = createWriteStream(OUTPUT_FILE.replace('.csv', '').concat('.output.csv'));
const reader = parse({
  delimiter: options.source === 'debit' ? ';' : ',',
  relaxQuotes: true,
});

console.log('file:', program.args.at(0));

console.log('source:', options.source);
console.log('folder:', options.folder);

function write(title: string, day: string, month: string, year: string, value: string, category = '❓UNCLASSIFIED', who = '❓UNKNOWN', source = 'DÉBITO INTER') {
  writer.write([
    title,
    day,
    month,
    category,
    source,
    who,
    value.replace('-', '').replace('.', ''),
    'False',
    year.slice(-2),
  ].join(';') + '\n');
}

function clear(value: string) {
  return value.replaceAll('"', '').trim();
}

function debit([date, title, value]: Array<string>) {
  value = clear(value).replace('R$', '').trim().replaceAll('.', '');
  const [day, month, year] = clear(date).split('/');
  title = clear(title);

  if (title.toLowerCase().includes('aplicacao')) return;
  if (title.toLowerCase().includes('compra')) return;
  if (title.toLowerCase().includes('liquidez')) return;
  if (title.toLowerCase().includes('variavel')) return;
  if (title.toLowerCase().includes('deposito')) return;
  if (title.toLowerCase().includes('fixa')) return;
  if (!value.startsWith('-')) return;

  let who = '❓UNKNOWN';
  let category = '❓UNCLASSIFIED';

  if (title.toLowerCase().includes('claro')) {
    who = 'PAULA & MARCOS';
    category = 'CONTAS';
  }

  write(title, day, month, year, value, category, who);
}

let counter = 1;

function credit(columns: Array<string>) {
  const [date, title, classification, _, price] = columns.map((col) => clear(col));
  console.log(`Processing line ${counter++}...`);
  const [day, month, year] = date.split('/');
  console.log(columns);

  if (price.includes('-')) return;
  if (classification.toLowerCase().includes('pagamento')) return;

  let who = '❓UNKNOWN';
  let category = '❓UNCLASSIFIED';

  if (
    classification === 'DROGARIA'
    || title.toLowerCase().includes('gran farma')
    || title.toLowerCase().includes('drogaria')
    || title.toLowerCase().includes('farmacia')
    || title.toLowerCase().includes('drogasil')
    || title.toLowerCase().includes('consulta')
  ) {
    who = 'PAULA';
    category = 'SAUDE';
  }

  if (
    title.toLowerCase().includes('supermercados')
    || title.toLowerCase().includes('joanin')
    || title.toLowerCase().includes('assai')
    || title.toLowerCase().includes('carrefour')
    || title.toLowerCase().includes('atacadao')
  ) {
    who = 'PAULA & MARCOS';
    category = 'MERCADO';
  }

  if (
    title.toLowerCase().includes('shell')
    || title.toLowerCase().includes('ipiranga')
    || title.toLowerCase().includes('posto')
  ) {
    who = 'PAULA & MARCOS';
    category = 'TRANSPORTE';
  }

  if (title.toLowerCase().includes('linkedin')) {
    who = 'MARCOS';
    category = 'ESTUDO';
  }

  if (title.toLowerCase().includes('pecuaria')) {
    who = 'PETS';
    category = 'PETS';
  }

  if (
    title.toLowerCase().includes('disneyplus')
    || title.toLowerCase().includes('netflix')
  ) {
    who = 'PAULA & MARCOS';
    category = 'STREAMMING';
  }

  if (
    title.toLowerCase().includes('microsoft')
    || title.toLowerCase().includes('cloud')
    || title.toLowerCase().includes('youtube')
    || title.toLowerCase().includes('gpt')
    || title.toLowerCase().includes('claude')
  ) {
    who = 'PAULA & MARCOS';
    category = 'ASSINATURAS';
  }

  if (title.toLowerCase().includes('iof')) {
    who = 'PAULA & MARCOS';
    category = 'IMPOSTO';
  }

  if (
    title.toLowerCase().includes('github')
    || title.toLowerCase().includes('cloud')
  ) {
    who = 'MARCOS';
    category = 'ASSINATURAS';
  }

  if (title.toLowerCase().includes('shopee')) {
    who = 'PAULA';
    category = 'ROUPA';
  }

  if (
    title.toLowerCase().includes('enel')
    || title.toLowerCase().includes('sabesp')
  ) {
    who = 'PAULA & MARCOS';
    category = 'CONTAS';
  }

  const value = clear(price).replace('R$', '').trim().replaceAll('.', '');

  write(title, day, month, year, value, category, who, 'CRÉDITO INTER');
}

const transformers = { debit, credit };

createReadStream(program.args.at(0)!)
  .pipe(reader)
  .on('data', transformers[options.source])
  .on('error', (err) => spinners.processing.fail('Error processing the file: ' + err.message))
  .on('end', () => spinners.processing.succeed('Done!'));

