# Firebase Security Rules for KickLab

## Firestore Security Rules

Arena använder separata rum i arenaV1 och en underkollektion players. Anonym autentisering krävs. Endast värden uppdaterar rummet. Resultat rapporteras av deltagarnas webbläsare och är avsedda för träning. En deltagare kan inte skriva i en annan deltagares dokument. Smeknamn och resultat kan finnas kvar efter stängning, men reglerna stoppar åtkomst efter stängning eller två timmar.

Aktiv publikdelning använder audienceV1. Äldre liveSessions är separata. Operatören väljer Dela med annan enhet i matchmenyn. Firebase ger då webbläsaren ett anonymt ID i minnet. Publiken öppnar public.html och anger koden eller använder public.html#KOD direkt. Koden ger läsbehörighet i högst två timmar. Stoppa delning tömmer matchinnehållet. Att stänga fliken utan att stoppa delningen kan lämna innehållet i databasen även efter att läsbehörigheten upphört.

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Helper function to check if user is authenticated
    function isAuthenticated() {
      return request.auth != null && request.auth.token.firebase.sign_in_provider != 'anonymous';
    }
    
    // Helper function to check if user is admin
    function isAdmin() {
      return isAuthenticated() && 
             request.auth.token.email == "fkrait@hotmail.com";
    }
    
    // Helper function to check if user owns the document
    function isOwner(userId) {
      return isAuthenticated() && request.auth.uid == userId;
    }
    
    // Users collection - users can read/write their own data
    match /users/{userId} {
      // Allow read if user owns the document or is admin
      allow read: if isOwner(userId) || isAdmin();
      
      // Allow write only to own document or if admin
      allow write: if isOwner(userId) || isAdmin();
      
      // Subcollections under users/{userId}
      match /{document=**} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if isOwner(userId) || isAdmin();
      }
    }
    
    // Live sessions - authenticated users can read/write
    // This allows operators and audience members to sync
    match /liveSessions/{sessionId} {
      // Anyone authenticated can read live sessions
      allow read: if isAuthenticated();
      
      // Anyone authenticated can create/update live sessions
      // (operator creates, updates during match)
      allow create: if isAuthenticated();
      allow update: if isAuthenticated();
      
      // Only admin or creator can delete
      allow delete: if isAdmin();
    }
    
    match /audienceV1/{code} {
      function operator() {
        return request.auth != null && request.auth.token.firebase.sign_in_provider == 'anonymous';
      }
      function current() {
        return resource.data.active && request.time < resource.data.createdAt + duration.value(2, 'h');
      }
      function valid() {
        let d = request.resource.data;
        return d.keys().hasOnly(['owner', 'createdAt', 'updatedAt', 'active', 'payload'])
          && d.owner == request.auth.uid && d.updatedAt == request.time
          && d.active is bool && d.payload is string && d.payload.size() <= 8192
          && (d.active || d.payload == '');
      }
      allow get: if current();
      allow create: if operator() && code.matches('^[A-Z0-9]{6}$') && valid()
        && request.resource.data.active && request.resource.data.createdAt == request.time;
      allow update: if operator() && resource.data.owner == request.auth.uid && valid()
        && request.resource.data.createdAt == resource.data.createdAt
        && (current() || !request.resource.data.active);
    }

    match /arenaV1/{code} {
      function guest() {
        return request.auth != null && request.auth.token.firebase.sign_in_provider == 'anonymous';
      }
      function active(room) {
        return room.phase != 'closed' && request.time < room.createdAt + duration.value(2, 'h');
      }
      function validRoom(d) {
        return d.keys().hasOnly(['host','createdAt','phase','mode','round','players','goal'])
          && d.host == request.auth.uid && d.round is int && d.round >= 0
          && d.players is list && d.players.size() <= 60
          && d.phase in ['lobby','play','results','closed']
          && d.mode in ['solo','teams','knockout','relay','group']
          && d.goal is int && d.goal >= 1 && d.goal <= 10000;
      }
      allow get: if guest() && active(resource.data);
      allow create: if guest() && code.matches('^[A-Z2-9]{8}$')
        && validRoom(request.resource.data) && request.resource.data.createdAt == request.time
        && request.resource.data.phase == 'lobby' && request.resource.data.round == 0;
      allow update: if guest() && resource.data.host == request.auth.uid
        && active(resource.data) && validRoom(request.resource.data)
        && request.resource.data.createdAt == resource.data.createdAt;
      match /players/{uid} {
        function room() {
          return get(/databases/$(database)/documents/arenaV1/$(code)).data;
        }
        function self() { return guest() && request.auth.uid == uid && active(room()); }
        allow read: if guest() && active(room());
        allow create: if self() && room().phase == 'lobby'
          && request.resource.data.keys().hasOnly(['name','joined','round','value'])
          && request.resource.data.name is string && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 18
          && request.resource.data.joined == request.time
          && request.resource.data.round == 0 && request.resource.data.value == 0;
        allow update: if self() && room().phase == 'play' && uid in room().players
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['round','value'])
          && request.resource.data.round == room().round && request.resource.data.value is int
          && (room().mode == 'group'
            ? request.resource.data.value > (resource.data.round == room().round ? resource.data.value : 0)
              && request.resource.data.value <= room().goal
            : resource.data.round < room().round && (request.resource.data.value == 0
              || (request.resource.data.value >= 80 && request.resource.data.value <= 10000)));
        allow delete: if guest() && active(room()) && room().phase == 'lobby'
          && (uid == request.auth.uid || room().host == request.auth.uid);
      }
    }

    match /{collection}/{document=**} {
      allow read, write: if collection != 'audienceV1' && collection != 'arenaV1' && isAdmin();
    }
  }
}
```

## Storage Rules (Om du använder Firebase Storage i framtiden)

```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    // User profile images
    match /users/{userId}/profile/{fileName} {
      allow read: if true; // Public read
      allow write: if request.auth != null && request.auth.uid == userId;
    }
    
    // Admin full access
    match /{allPaths=**} {
      allow read, write: if request.auth != null && 
                           request.auth.token.email == "fkrait@hotmail.com";
    }
  }
}
```

## Hur man applicerar reglerna

1. Gå till [Firebase Console](https://console.firebase.google.com/)
2. Välj ditt projekt (kicklab-73cbb)
3. Gå till **Firestore Database** i menyn till vänster
4. Klicka på fliken **Rules**
5. Kopiera och klistra in reglerna ovan
6. Klicka på **Publish** för att aktivera reglerna

## Viktiga säkerhetskoncept

### Autentisering
- Alla skrivoperationer kräver att användaren är inloggad
- Användare kan bara läsa och skriva sin egen data
- Admin (fkrait@hotmail.com) har full åtkomst till allt

### Live Sessions
- Alla inloggade användare kan läsa live sessions (för publikvy)
- Alla inloggade användare kan skapa och uppdatera live sessions (för operatör och synk)
- Detta möjliggör realtidssynk mellan operatör och publikvy

### Dataintegritet
- Endast dokumentets ägare kan modifiera sin egen data
- Admin kan alltid läsa och skriva all data för support och administration

## Testning av regler

Du kan testa reglerna i Firebase Console under **Rules → Rules Playground**:

### Test 1: Användare läser sin egen data
```
Operation: get
Location: /users/USER_ID
Auth: Authenticated user with uid = USER_ID
Result: ✅ Allow
```

### Test 2: Användare försöker läsa någon annans data
```
Operation: get
Location: /users/OTHER_USER_ID
Auth: Authenticated user with uid = USER_ID
Result: ❌ Deny
```

### Test 3: Admin läser någon annans data
```
Operation: get
Location: /users/ANY_USER_ID
Auth: Authenticated user with email = fkrait@hotmail.com
Result: ✅ Allow
```

### Test 4: Inloggad användare läser live session
```
Operation: get
Location: /liveSessions/ABC123
Auth: Any authenticated user
Result: ✅ Allow
```

### Test 5: Ej inloggad användare försöker läsa live session
```
Operation: get
Location: /liveSessions/ABC123
Auth: null (not authenticated)
Result: ❌ Deny
```
