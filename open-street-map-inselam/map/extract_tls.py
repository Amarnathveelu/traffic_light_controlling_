import gzip, re
with gzip.open(r'd:\Zhahi Clinet Projects\smart-traffic-system\open-street-map-inselam\map\osm.net.xml.gz', 'rt', encoding='utf-8') as f:
    content = f.read()
    ids = re.findall(r'tlLogic id="([^"]+)"', content)
    with open('tls_list.txt', 'w') as out:
        out.write('\n'.join(ids))
print(f"Extraction complete. Found {len(ids)} IDs.")
