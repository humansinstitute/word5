package ai.otherstuff.word5

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class RecapPublishingTest {
    @Test fun independentInitialStateNeverClaimsDailyPost(){
        val state=RecapPublishing()
        assertFalse(state.busy);assertFalse(state.failed)
        assertTrue(state.status.contains("Ready to share your recap"))
    }
    @Test fun amberTimeoutEndsProgressAndAllowsExplicitRetry()=runBlocking {
        val state=RecapPublishing()
        try{state.attempt({true}){state.progress("Approve in Amber");withTimeout(1){delay(1000)};"Recap posted to Nostr"};fail()}catch(_:TimeoutCancellationException){}
        assertFalse(state.busy);assertTrue(state.failed);assertTrue(state.status.contains("timed out"));assertFalse(state.status.contains("Relay acceptance confirmed"))
        state.attempt({true}){"Recap posted to Nostr"}
        assertFalse(state.failed);assertTrue(state.status.contains("Relay acceptance confirmed for this recap"))
    }
    @Test fun uploadFailureAndRelayUncertaintyRemainRetryable()=runBlocking {
        for(message in listOf("Card upload failed (503); nothing posted","No relay confirmed publication; retry","Amber permission declined")){
            val state=RecapPublishing()
            try{state.attempt({true}){error(message)};fail()}catch(_:IllegalStateException){}
            assertFalse(state.busy);assertTrue(state.failed);assertTrue(state.status.contains(message));assertTrue(state.status.contains("Recap not confirmed"))
        }
    }
    @Test fun knownUploadRejectionDoesNotImplyAPostWasSent()=runBlocking {
        val state=RecapPublishing()
        try{state.attempt({true}){throw RecapUploadRejected(400)};fail()}catch(_:RecapUploadRejected){}
        assertFalse(state.busy);assertTrue(state.failed)
        assertTrue(state.status.contains("Your recap was not posted"));assertFalse(state.status.contains("may already be public"))
        state.attempt({true}){"Recap posted to Nostr"};assertFalse(state.failed)
    }
    @Test fun cancellationAndDraftEditsClearProgressAndPriorSuccess()=runBlocking {
        val state=RecapPublishing()
        try{state.attempt({true}){throw CancellationException()};fail()}catch(_:CancellationException){}
        assertFalse(state.busy);assertTrue(state.status.contains("cancelled"))
        state.attempt({true}){"Recap posted to Nostr"};state.reset()
        assertTrue(state.status.contains("Ready to share your recap"));assertFalse(state.failed)
    }
    @Test fun accountChangeCannotReportSuccess()=runBlocking {
        val state=RecapPublishing();var current=true
        try{state.attempt({current}){state.cancel();current=false;"Recap posted to Nostr"};fail()}catch(_:IllegalStateException){}
        assertFalse(state.status.contains("Relay acceptance confirmed"));assertFalse(state.busy)
    }
}
