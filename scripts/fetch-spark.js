// Downloads a portable Python + PySpark + Java 17 into vendor/ so target PCs need nothing installed.
// Runs on the BUILD machine (Windows x64, internet needed once). Skipped if already there.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process')
const root = path.join(__dirname, '..', 'vendor'), py = path.join(root, 'python'), jre = path.join(root, 'jre')
const pyExe = path.join(py, 'python.exe'), done = path.join(py, '.ready')
const javaOk = () => fs.existsSync(path.join(jre, 'bin', 'java.exe'))
if (fs.existsSync(done) && javaOk()) process.exit(0)
if (process.platform !== 'win32') { console.error('The bundled Python/Java are for Windows only.'); process.exit(1) }

const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' })
const get = (url, file) => run('curl', ['-fL', '--retry', '3', '-o', file, url]) // curl and tar ship with Windows 10+
const fresh = (dir) => { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }) }

fs.mkdirSync(root, { recursive: true })
if (!javaOk()) {
  console.log('Downloading Java 17 runtime...')
  const zip = path.join(root, 'jre.zip')
  get('https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jre/hotspot/normal/eclipse', zip)
  fresh(jre); run('tar', ['-xf', zip, '-C', jre, '--strip-components=1']); fs.rmSync(zip)
}
if (!fs.existsSync(done)) {
  console.log('Downloading Python and PySpark (several hundred MB)...')
  const zip = path.join(root, 'python.zip'), getPip = path.join(root, 'get-pip.py')
  get('https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip', zip)
  fresh(py); run('tar', ['-xf', zip, '-C', py]); fs.rmSync(zip)
  const pth = path.join(py, 'python312._pth') // let the embedded Python see installed packages
  fs.writeFileSync(pth, fs.readFileSync(pth, 'utf8').replace('#import site', 'import site'))
  get('https://bootstrap.pypa.io/get-pip.py', getPip)
  run(pyExe, [getPip, '--no-warn-script-location']); fs.rmSync(getPip)
  run(pyExe, ['-m', 'pip', 'install', '--no-warn-script-location', 'setuptools', 'wheel'])
  run(pyExe, ['-m', 'pip', 'install', '--no-warn-script-location', '--no-build-isolation', 'pyspark==4.0.2'])
  run(pyExe, ['-c', 'import pyspark; print("PySpark", pyspark.__version__)'])
  fs.writeFileSync(done, 'ok')
}
console.log('Python + Java ready in vendor/')
