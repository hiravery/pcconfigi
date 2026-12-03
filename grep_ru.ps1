Get-ChildItem js | ForEach-Object {
    $p = Join-Path 'js' $_.Name
    Select-String -Path $p -Pattern '[А-Яа-яЁё]' | ForEach-Object { $_.Line.Trim() }
} | Select-Object -Unique | Select-Object -First 150
