import urllib.parse, urllib.request, json
url="https://www.linkedin.com/oauth/v2/accessToken"
cases=[
 ("invalid_id_invalid_secret", "invalid-client-id", "invalid-secret"),
 ("missing_secret", "invalid-client-id", ""),
]
for name,cid,sec in cases:
    data=urllib.parse.urlencode({"grant_type":"authorization_code","code":"dmaic-diagnostic-dummy-code","redirect_uri":"https://relay.duitpoket.fun/auth/callback/linkedin","client_id":cid,"client_secret":sec}).encode()
    req=urllib.request.Request(url,data=data,headers={"Content-Type":"application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req,timeout=15) as r:
            print(name,r.status,r.read().decode()[:300])
    except urllib.error.HTTPError as e:
        print(name,e.code,e.read().decode()[:300])
