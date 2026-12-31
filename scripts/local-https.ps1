# Gives the dev server a fixed address on this PC: https://arc-core.localhost
# Run once, in PowerShell 7:  pwsh scripts/local-https.ps1
# Undo it with:               pwsh scripts/local-https.ps1 -Remove
#
# Makes one certificate, good for that name only, and trusts it for your Windows
# account. It cannot vouch for any other site. Windows asks you to confirm.
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'arc-core.localhost'
$folder = Join-Path $HOME '.arc-core-3d'
$store = [Security.Cryptography.X509Certificates.X509Store]::new('Root', 'CurrentUser')
$store.Open('ReadWrite')
try {
  # Clear out earlier ones, so old certificates do not pile up.
  foreach ($old in @($store.Certificates | Where-Object Subject -eq "CN=$name")) { $store.Remove($old) }
  foreach ($file in 'cert.pem', 'key.pem') {
    $path = Join-Path $folder $file
    if (Test-Path $path) { Remove-Item $path }
  }
  if ($Remove) { 'Removed. node dev.js is back to http://127.0.0.1:5173'; return }

  $key = [Security.Cryptography.ECDsa]::Create([Security.Cryptography.ECCurve+NamedCurves]::nistP256)
  $ask = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$name", $key, 'SHA256')
  $names = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
  $names.AddDnsName($name)
  $ask.CertificateExtensions.Add($names.Build())
  $ask.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true))
  $ask.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new('DigitalSignature', $true))
  $use = [Security.Cryptography.OidCollection]::new()
  [void]$use.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1')) # web servers only
  $ask.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($use, $false))
  $now = [DateTimeOffset]::UtcNow
  $cert = $ask.CreateSelfSigned($now.AddDays(-1), $now.AddYears(2))

  # Only the public half goes to Windows. The key stays in your user folder.
  $store.Add([Security.Cryptography.X509Certificates.X509Certificate2]::new($cert.RawData))
  [void](New-Item -ItemType Directory -Force $folder)
  Set-Content (Join-Path $folder 'key.pem') $key.ExportPkcs8PrivateKeyPem()
  Set-Content (Join-Path $folder 'cert.pem') $cert.ExportCertificatePem()
  "Ready until $($cert.NotAfter.ToString('d MMM yyyy')). Run node dev.js, then open https://$name"
} finally { $store.Close() }
