# Firebase Security Rules for KickLab

## Firestore Security Rules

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

    match /{collection}/{document=**} {
      allow read, write: if collection != 'audienceV1' && isAdmin();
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
